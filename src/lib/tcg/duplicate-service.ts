import type { CardRarity, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { statsCommunityIdForSession } from "@/lib/community-stats";
import { lockCommunityProgress } from "@/lib/member-stats";
import { plural } from "@/lib/plural";
import { isTcgEnabled } from "@/lib/tcg/config";
import { trackMissionProgress } from "@/lib/missions/hooks";
import { setCodesOfGame } from "@/lib/tcg/album-game-rules";
import { trySyncAlbumRewards } from "@/lib/tcg/album-reward-service";
import { pickIndex, type Rng } from "@/lib/tcg/booster-rules";
import { secureRng } from "@/lib/tcg/booster-service";
import { CARD_VIEW_SELECT, toCardView, type CardView } from "@/lib/tcg/card-view";
import { countCatalogue, listCraftableMissingIds } from "@/lib/tcg/catalogue-counts";
import {
  CRAFT_REFUSAL,
  ENGAGED_REFUSAL,
  KEPT_COPIES,
  RECYCLE_REFUSAL,
  TRADE_DAILY_CAP,
  craftBlocker,
  craftCost,
  isCraftableRarity,
  isExclusiveCard,
  isRecyclableRarity,
  recycleGain,
  spareCopies,
  tradeWindowStart,
  type RecyclableRarity,
} from "@/lib/tcg/duplicate-rules";
import { engagedCopies, tradeBlocker } from "@/lib/tcg/trade-engagement";

/**
 * T05 : doublons (recyclage, fabrication) et validation d'un échange de cartes. Tout est SANS EFFET tant que `TCG_ENABLED` est éteint.
 * Les offres d'échange (proposer, accepter, annuler) sont dans `trade-service.ts`.
 *
 * Concurrence : chaque opération verrouille (`FOR UPDATE`) la ligne de stats du membre, comme l'ouverture d'un booster, donc les
 * opérations d'un même membre sont sérialisées ; un échange verrouille les DEUX membres dans l'ordre des identifiants (pas d'interblocage).
 * Idempotence : l'état (quantités, fragments) fait foi, rien n'est rejoué : un double clic ne recycle jamais la dernière copie,
 * ne débite jamais sous zéro et un échange déjà exécuté échoue au second passage (le doublon cédé n'existe plus).
 */

const TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

const NOT_OPEN = "Le jeu de cartes n'est pas encore ouvert.";
export const NOT_MEMBER = "Tu dois être membre actif de la communauté pour utiliser le jeu de cartes.";
/** Jeu inconnu OU importé mais pas encore activé : même phrase, pour ne pas annoncer un jeu à venir. */
const UNKNOWN_GAME = "Ce jeu n'existe pas dans l'album.";
export const PARTNER_NOT_MEMBER = "Ton ami n'est pas membre de cette communauté.";

export type DuplicateResult<T> = ({ ok: true } & T) | { ok: false; error: string };

type Tx = Prisma.TransactionClient;

function scoped(tx: Tx, communityId: string) {
  return scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
}

/** Refus métier levé DANS une transaction pour l'annuler en entier (jamais avalé : converti en `{ ok: false }` par `refusable`). */
export class Refusal extends Error {}

export async function refusable<T>(work: () => Promise<DuplicateResult<T>>): Promise<DuplicateResult<T>> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, error: error.message };
    throw error;
  }
}

export async function lockMember(tx: Tx, communityId: string, userId: string): Promise<boolean> {
  if (!(await lockCommunityProgress(tx, communityId, userId))) return false;
  const scopedDb = scoped(tx, communityId);
  await scopedDb.communityMemberStats.createMany({ data: [{ communityId, userId }], skipDuplicates: true });
  await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;
  return true;
}

async function addCopies(tx: Tx, communityId: string, userId: string, cardId: string, quantity: number): Promise<void> {
  const scopedDb = scoped(tx, communityId);
  await scopedDb.cardInventory.upsert({
    where: { communityId_userId_cardId: { communityId, userId, cardId } },
    create: { communityId, userId, cardId, quantity },
    update: { quantity: { increment: quantity } },
  });
}

/** Retire `quantity` exemplaires en gardant toujours `KEPT_COPIES` et les `engaged` : `false` si le stock a changé entre-temps. */
async function removeSpareCopies(tx: Tx, communityId: string, userId: string, cardId: string, quantity: number, engaged: number): Promise<boolean> {
  const scopedDb = scoped(tx, communityId);
  const result = await scopedDb.cardInventory.updateMany({
    where: { communityId, userId, cardId, quantity: { gte: quantity + KEPT_COPIES + engaged } },
    data: { quantity: { decrement: quantity } },
  });
  return result.count === 1;
}

async function ownedQuantity(tx: Tx, communityId: string, userId: string, cardId: string): Promise<number> {
  const scopedDb = scoped(tx, communityId);
  const row = await scopedDb.cardInventory.findUnique({ where: { communityId_userId_cardId: { communityId, userId, cardId } }, select: { quantity: true } });
  return row?.quantity ?? 0;
}

export async function addFragments(tx: Tx, communityId: string, userId: string, rarity: RecyclableRarity, amount: number): Promise<number> {
  const scopedDb = scoped(tx, communityId);
  await scopedDb.fragmentBalance.createMany({ data: [{ communityId, userId, rarity }], skipDuplicates: true });
  await scopedDb.fragmentBalance.updateMany({ where: { communityId, userId, rarity }, data: { amount: { increment: amount } } });
  return (await scopedDb.fragmentBalance.findUniqueOrThrow({ where: { communityId_userId_rarity: { communityId, userId, rarity } } })).amount;
}

/** Soldes de fragments : seulement les raretés recyclables (Mythique et Sommet n'ont aucun barème, donc aucun solde). */
export type FragmentTotals = Record<RecyclableRarity, number>;

export async function getFragmentBalances(userId: string, communityId: string | null): Promise<FragmentTotals> {
  const totals: FragmentTotals = { COMMON: 0, RARE: 0, EPIC: 0, LEGENDARY: 0 };
  if (!isTcgEnabled()) return totals;
  const id = await statsCommunityIdForSession(communityId);
  const rows = await prisma.$transaction(async (tx) => {
    const scopedDb = scoped(tx, id);
    return scopedDb.fragmentBalance.findMany({ where: { communityId: id, userId } });
  });
  for (const row of rows) if (isRecyclableRarity(row.rarity)) totals[row.rarity] = row.amount;
  return totals;
}

/**
 * Recycle `count` doublons d'une carte en fragments de sa rareté. On garde toujours 1 exemplaire : refus s'il n'y a pas assez de
 * doublons. Atomique (cartes retirées et fragments crédités, ou rien).
 */
export async function recycleDuplicates(
  userId: string, communityId: string | null, cardId: string, count: number = 1,
): Promise<DuplicateResult<{ recycled: number; fragmentsGained: number; rarity: RecyclableRarity; fragments: number; copiesLeft: number }>> {
  if (!isTcgEnabled()) return { ok: false, error: NOT_OPEN };
  if (!Number.isSafeInteger(count) || count < 1) return { ok: false, error: "Indique un nombre de doublons à recycler d'au moins 1." };
  const id = await statsCommunityIdForSession(communityId);
  const result = await refusable<{ recycled: number; fragmentsGained: number; rarity: RecyclableRarity; fragments: number; copiesLeft: number }>(() => prisma.$transaction(async (tx) => {
    if (!(await lockMember(tx, id, userId))) return { ok: false as const, error: NOT_MEMBER };
    const card = await tx.card.findUnique({ where: { id: cardId }, select: { rarity: true } });
    if (!card) return { ok: false as const, error: "Cette carte n'existe pas." };
    if (!isRecyclableRarity(card.rarity)) return { ok: false as const, error: RECYCLE_REFUSAL };
    const quantity = await ownedQuantity(tx, id, userId, cardId);
    const engaged = await engagedCopies(tx, id, userId, cardId);
    const spare = spareCopies(quantity, engaged);
    if (spare < 1 && spareCopies(quantity) > 0) return { ok: false as const, error: ENGAGED_REFUSAL };
    if (spare < 1) return { ok: false as const, error: "Tu n'as aucun doublon de cette carte : le dernier exemplaire est toujours conservé." };
    if (count > spare) return { ok: false as const, error: `Tu n'as que ${spare} ${plural(spare, "doublon")} de cette carte à recycler (${engaged > 0 ? "le dernier exemplaire et ceux promis dans un échange sont conservés" : "le dernier exemplaire est conservé"}).` };
    if (!(await removeSpareCopies(tx, id, userId, cardId, count, engaged))) throw new Refusal("Tes cartes ont changé entre-temps : réessaie.");
    const gained = recycleGain(card.rarity, count);
    const fragments = await addFragments(tx, id, userId, card.rarity, gained);
    return { ok: true as const, recycled: count, fragmentsGained: gained, rarity: card.rarity, fragments, copiesLeft: quantity - count };
  }, TX_OPTIONS));
  // R08 : recyclage réussi (un refus ne compte pas) ; compte les exemplaires recyclés.
  if (result.ok) await trackMissionProgress("card-recycled", userId, id, "CARD_RECYCLED", result.recycled);
  return result;
}

export interface CraftRequest {
  /** Clé de jeu de l'album (`AlbumGame.key`). */
  gameKey: string;
  rarity: CardRarity;
}

/**
 * Fabrique UNE carte tirée au hasard parmi celles qui MANQUENT au membre dans un jeu et une rareté, contre des fragments de cette
 * rareté (10 × le gain de recyclage). Décision du propriétaire (22/12/2026) : elle remplace la fabrication d'une carte choisie. Jamais
 * une carte exclusive, inactive, Mythique ou Sommet. Tirage uniforme, sous le verrou du membre : deux appels simultanés ne donnent
 * jamais la même carte. Atomique : débit conditionnel (jamais sous zéro) et carte créditée, ou rien ; un refus ne débite rien.
 * Aucun refus ne décrit une carte manquante, et un jeu pas encore activé répond comme un jeu inconnu.
 */
export async function craftMissingCard(
  userId: string, communityId: string | null, { gameKey, rarity }: CraftRequest, rng: Rng = secureRng,
): Promise<DuplicateResult<{ card: CardView; cost: number; fragments: number }>> {
  if (!isTcgEnabled()) return { ok: false, error: NOT_OPEN };
  const id = await statsCommunityIdForSession(communityId);
  const result = await refusable<{ card: CardView; cost: number; fragments: number }>(() => prisma.$transaction(async (tx) => {
    if (!(await lockMember(tx, id, userId))) return { ok: false as const, error: NOT_MEMBER };
    if (!isCraftableRarity(rarity)) return { ok: false as const, error: CRAFT_REFUSAL };
    const member = { userId, communityId: id };
    const setCodes = setCodesOfGame(gameKey);
    const catalogue = await countCatalogue(tx, member, setCodes);
    if (catalogue.length === 0) return { ok: false as const, error: UNKNOWN_GAME };
    const missingIds = await listCraftableMissingIds(tx, member, setCodes, rarity);
    const scopedDb = scoped(tx, id);
    const balance = { communityId_userId_rarity: { communityId: id, userId, rarity } };
    const before = (await scopedDb.fragmentBalance.findUnique({ where: balance, select: { amount: true } }))?.amount ?? 0;
    const missingExclusive = catalogue.reduce((sum, row) => sum + row.missingExclusive, 0);
    const blocker = craftBlocker({ rarity, missing: missingIds.length, missingExclusive, fragments: before });
    if (blocker) return { ok: false as const, error: blocker.message };

    const cost = craftCost(rarity);
    const debited = await scopedDb.fragmentBalance.updateMany({ where: { communityId: id, userId, rarity, amount: { gte: cost } }, data: { amount: { decrement: cost } } });
    if (debited.count === 0) throw new Refusal("Tes fragments ont changé entre-temps : réessaie.");
    const card = await tx.card.findUniqueOrThrow({ where: { id: missingIds[pickIndex(missingIds.length, rng)] }, select: CARD_VIEW_SELECT });
    await addCopies(tx, id, userId, card.id, 1);
    const { amount: fragments } = await scopedDb.fragmentBalance.findUniqueOrThrow({ where: balance, select: { amount: true } });
    return { ok: true as const, card: toCardView(card), cost, fragments };
  }, TX_OPTIONS));
  // R08 : fabrication réussie (un refus ne compte pas).
  if (result.ok) {
    await trackMissionProgress("card-crafted", userId, id, "CARD_CRAFTED", 1);
    await trySyncAlbumRewards("card-crafted", userId, id);
  }
  return result;
}

/** Échanges déjà faits par `userId` dans le jour civil Europe/Paris de `nowMs`. Lecture seule. */
export async function tradesDoneToday(userId: string, nowMs: number): Promise<number> {
  const row = await prisma.rateLimitWindow.findUnique({ where: { key_windowStart: { key: tradeSlotKey(userId), windowStart: tradeWindowStart(nowMs) } }, select: { count: true } });
  return Math.min(TRADE_DAILY_CAP, row?.count ?? 0);
}

const tradeSlotKey = (userId: string) => `tcg-trade:${userId}`;

/** Compte un échange pour `userId` dans le jour civil Europe/Paris (même jour que le booster quotidien) ; `false` au-delà du plafond. Même table que les autres plafonds partagés, dans la transaction. */
async function consumeTradeSlot(tx: Tx, userId: string, nowMs: number): Promise<boolean> {
  const key = tradeSlotKey(userId);
  const windowStart = tradeWindowStart(nowMs);
  const rows = await tx.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimitWindow" ("key", "windowStart", "count") VALUES (${key}, ${windowStart}, 1)
    ON CONFLICT ("key", "windowStart") DO UPDATE SET "count" = "RateLimitWindow"."count" + 1
    RETURNING "count"
  `;
  await tx.$executeRaw`DELETE FROM "RateLimitWindow" WHERE "key" = ${key} AND "windowStart" < ${windowStart}`;
  return (rows[0]?.count ?? Number.POSITIVE_INFINITY) <= TRADE_DAILY_CAP;
}

export interface CardTradeInput {
  initiatorId: string;
  partnerId: string;
  communityId: string | null;
  /** Carte cédée par l'initiateur. */
  offeredCardId: string;
  /** Carte cédée par le partenaire. */
  requestedCardId: string;
  now?: number;
  /** Prend l'offre acceptée, dans la transaction et sous les verrous : `false` si elle n'est plus en attente. */
  claim?: (tx: Tx, communityId: string) => Promise<boolean>;
}

export const OFFER_GONE = "Cette offre n'est plus disponible.";

/**
 * Exécute un échange DÉJÀ consenti par les deux membres (`acceptTrade`, `trade-service.ts`, apporte l'offre et la prend avec `claim`).
 * Règles du cahier T05 : entre amis (amitié ACCEPTED) membres actifs de la même communauté, carte contre carte de même rareté,
 * 3 échanges par jour au plus et par joueur. Règles de moteur : on ne cède que des doublons (jamais la dernière copie), deux cartes
 * différentes, aucune carte exclusive ni retirée du catalogue, aucun blocage entre les deux. Atomique : l'offre, les deux inventaires et les deux compteurs changent
 * ensemble, ou rien : tout refus est levé pour annuler aussi la prise de l'offre.
 */
export async function executeCardTrade(input: CardTradeInput): Promise<DuplicateResult<{ offeredCardId: string; requestedCardId: string; rarity: CardRarity }>> {
  if (!isTcgEnabled()) return { ok: false, error: NOT_OPEN };
  const { initiatorId, partnerId, offeredCardId, requestedCardId } = input;
  if (initiatorId === partnerId) return { ok: false, error: "Tu ne peux pas échanger avec toi-même." };
  if (offeredCardId === requestedCardId) return { ok: false, error: "Un échange porte sur deux cartes différentes." };
  const id = await statsCommunityIdForSession(input.communityId);
  const nowMs = input.now ?? Date.now();
  const result = await refusable<{ offeredCardId: string; requestedCardId: string; rarity: CardRarity }>(() => prisma.$transaction(async (tx) => {
    // Les phrases s'adressent à la personne qui agit : celle qui accepte l'offre, sinon l'initiateur.
    const actorId = input.claim ? partnerId : initiatorId;
    for (const userId of [initiatorId, partnerId].sort()) {
      if (!(await lockMember(tx, id, userId))) throw new Refusal(userId === actorId ? NOT_MEMBER : PARTNER_NOT_MEMBER);
    }
    const blocker = await tradeBlocker(tx, actorId, actorId === initiatorId ? partnerId : initiatorId);
    if (blocker) throw new Refusal(blocker);
    if (input.claim && !(await input.claim(tx, id))) throw new Refusal(OFFER_GONE);
    const cards = await tx.card.findMany({ where: { id: { in: [offeredCardId, requestedCardId] } }, select: { id: true, rarity: true, metadata: true, active: true } });
    const offered = cards.find((card) => card.id === offeredCardId);
    const requested = cards.find((card) => card.id === requestedCardId);
    if (!offered || !requested) throw new Refusal("Une des cartes n'existe pas.");
    if (!offered.active || !requested.active) throw new Refusal("Une des cartes n'est plus au catalogue.");
    if (isExclusiveCard(offered.metadata) || isExclusiveCard(requested.metadata)) throw new Refusal("Les cartes exclusives ne s'échangent pas.");
    if (offered.rarity !== requested.rarity) throw new Refusal("Un échange se fait carte contre carte de même rareté.");
    // L'offre acceptée ne compte plus : le doublon qu'elle engageait est justement celui qui part.
    const [offeredEngaged, requestedEngaged] = [await engagedCopies(tx, id, initiatorId, offeredCardId), await engagedCopies(tx, id, partnerId, requestedCardId)];
    if (spareCopies(await ownedQuantity(tx, id, initiatorId, offeredCardId), offeredEngaged) < 1) throw new Refusal(input.claim ? "Ton ami n'a plus de doublon de cette carte à céder." : "Tu ne peux céder qu'un doublon : le dernier exemplaire d'une carte est conservé.");
    if (spareCopies(await ownedQuantity(tx, id, partnerId, requestedCardId), requestedEngaged) < 1) throw new Refusal(input.claim ? "Tu n'as plus de doublon libre de cette carte : le dernier exemplaire et ceux promis dans un échange sont conservés." : "Ton ami n'a pas de doublon de cette carte à céder.");
    // Plafond compté en dernier : seul un échange valide consomme un créneau ; un refus annule la transaction (compteurs compris).
    const [mine, theirs] = [`Limite atteinte : ${TRADE_DAILY_CAP} échanges par jour. Reviens demain.`, `Ton ami a atteint sa limite de ${TRADE_DAILY_CAP} échanges par jour.`];
    // Compteurs globaux, pris dans l'ordre des identifiants : les verrous de membre sont par serveur et n'ordonnent pas deux échanges croisés.
    for (const userId of [initiatorId, partnerId].sort()) {
      if (!(await consumeTradeSlot(tx, userId, nowMs))) throw new Refusal(userId === actorId ? mine : theirs);
    }
    if (!(await removeSpareCopies(tx, id, initiatorId, offeredCardId, 1, offeredEngaged)) || !(await removeSpareCopies(tx, id, partnerId, requestedCardId, 1, requestedEngaged))) {
      throw new Refusal("Les cartes ont changé entre-temps : réessaie.");
    }
    await addCopies(tx, id, partnerId, offeredCardId, 1);
    await addCopies(tx, id, initiatorId, requestedCardId, 1);
    return { ok: true as const, offeredCardId, requestedCardId, rarity: offered.rarity };
  }, TX_OPTIONS));
  // R08 : échange réussi, compté pour les DEUX participants (un refus n'écrit rien, donc ne compte pas).
  if (result.ok) {
    const when = new Date(nowMs);
    await trackMissionProgress("card-traded", initiatorId, id, "CARD_TRADED", 1, when);
    await trackMissionProgress("card-traded", partnerId, id, "CARD_TRADED", 1, when);
    for (const userId of [initiatorId, partnerId]) await trySyncAlbumRewards("card-traded", userId, id);
  }
  return result;
}
