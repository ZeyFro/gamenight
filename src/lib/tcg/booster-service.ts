import { randomInt, randomUUID } from "node:crypto";
import type { BoosterSource, CardRarity, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { statsCommunityIdForSession } from "@/lib/community-stats";
import { lockCommunityProgress } from "@/lib/member-stats";
import { spendXpBalance } from "@/lib/xp-shop";
import { plural } from "@/lib/plural";
import { CREATE_SESSION_XP_WINDOW_MS, SESSION_VALIDATED_BONUS_DAILY_CAP } from "@/lib/xp";
import { isExclusiveCard } from "@/lib/tcg/duplicate-rules";
import { isTcgEnabled } from "@/lib/tcg/config";
import { trackMissionProgress } from "@/lib/missions/hooks";
import {
  BOOSTER_DAILY_PURCHASE_CAP,
  BOOSTER_XP_PRICE,
  boosterDayKey,
  drawBooster,
  sessionPlayedInstant,
  tallyDraw,
  type Rng,
} from "@/lib/tcg/booster-rules";

/**
 * T04 : obtention et ouverture des boosters. Tout est SANS EFFET tant que `TCG_ENABLED` est éteint (`isTcgEnabled`).
 *
 * « Jour joué » (jour civil Europe/Paris), un seul booster gratuit par membre et par jour, quel que soit le nombre de signaux :
 *  - SESSION_PLAYED : le membre est coché « présent » à une soirée dans `submitSessionResultsAction` (présence confirmée par
 *    l'organisateur, la même source que le bonus de présence). On n'utilise PAS le ledger PARTICIPATE : il est versé à la
 *    VALIDATION de la soirée (avant qu'on y ait joué) et récompense déjà le booster « soirée validée ».
 *  - STEAM : une ligne `SteamPlayDay` avec du temps compté ce jour-là ET le réglage `steamPlayXpEnabled` toujours allumé
 *    (même confidentialité que R06 : un membre qui coupe le réglage ne reçoit plus rien, jamais de lecture Steam en plus).
 * Le « jour joué » d'une soirée est celui de sa date de tenue (`sessionPlayedInstant`), pas celui de la saisie des résultats.
 * Idempotence : clé unique du registre `(communauté, membre, source, sourceId)` avec sourceId = jour (DAILY_PLAY), id de la
 * soirée (SESSION_VALIDATED) ou identifiant d'achat (XP_PURCHASE). Pas de rattrapage : un jour sans signal n'est jamais payé après coup.
 */

const TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

const NOT_OPEN = "Le jeu de cartes n'est pas encore ouvert.";
const NOT_MEMBER = "Tu dois être membre actif de la communauté pour utiliser le jeu de cartes.";

export type BoosterResult<T> = ({ ok: true } & T) | { ok: false; error: string };

/** Générateur par défaut : source cryptographique (jamais `Math.random`). Les tests injectent le leur. */
export const secureRng: Rng = () => randomInt(0, 2 ** 32) / 2 ** 32;

type Tx = Prisma.TransactionClient;

function scoped(tx: Tx, communityId: string) {
  return scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
}

/** Octroie 1 booster, idempotent. `false` si déjà octroyé, hors communauté ou condition non remplie. */
async function grantBooster(
  userId: string,
  communityId: string | null,
  source: BoosterSource,
  sourceId: string,
  now: Date,
  precondition?: (tx: Tx, id: string) => Promise<boolean>,
): Promise<boolean> {
  const id = await statsCommunityIdForSession(communityId);
  return prisma.$transaction(async (tx) => {
    if (!(await lockCommunityProgress(tx, id, userId))) return false;
    if (precondition && !(await precondition(tx, id))) return false;
    return creditBoosterInTx(tx, id, userId, source, sourceId, now);
  }, TX_OPTIONS);
}

/**
 * Crédite 1 booster DANS la transaction de l'appelant (registre + stock), idempotent par la clé unique du registre. Ne vérifie ni
 * l'interrupteur ni l'appartenance : l'appelant les a déjà contrôlés (verrou `lockCommunityProgress`). `false` si déjà crédité.
 */
export async function creditBoosterInTx(
  tx: Tx, communityId: string, userId: string, source: BoosterSource, sourceId: string, now: Date,
): Promise<boolean> {
  const scopedDb = scoped(tx, communityId);
  const created = await scopedDb.boosterLedger.createMany({
    data: [{ communityId, userId, source, sourceId, dayKey: boosterDayKey(now) }],
    skipDuplicates: true,
  });
  if (created.count === 0) return false;
  await scopedDb.boosterBalance.createMany({ data: [{ communityId, userId }], skipDuplicates: true });
  await scopedDb.boosterBalance.updateMany({ where: { communityId, userId }, data: { count: { increment: 1 } } });
  return true;
}

export type DailyPlaySignal = "SESSION_PLAYED" | "STEAM";

/** 1 booster gratuit pour le jour Paris de `now` (pour SESSION_PLAYED : l'instant du jour joué de la soirée, voir `sessionPlayedInstant`). `true` seulement si un nouveau booster a été octroyé. */
export async function grantDailyPlayBooster(
  userId: string, communityId: string | null, signal: DailyPlaySignal, now: Date = new Date(),
): Promise<boolean> {
  if (!isTcgEnabled()) return false;
  const dayKey = boosterDayKey(now);
  return grantBooster(userId, communityId, "DAILY_PLAY", dayKey, now, async (tx, id) => {
    if (signal === "SESSION_PLAYED") return true;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { steamPlayXpEnabled: true } });
    if (!user?.steamPlayXpEnabled) return false;
    const scopedDb = scoped(tx, id);
    const day = await scopedDb.steamPlayDay.findUnique({ where: { communityId_userId_dayKey: { communityId: id, userId, dayKey } } });
    return (day?.minutes ?? 0) > 0;
  });
}

/**
 * « Jour joué » d'une soirée dont les résultats viennent d'être saisis : le jour compté est celui de la TENUE de la soirée
 * (`sessionPlayedInstant` : jamais au-delà d'aujourd'hui, rien au-delà de `DAILY_PLAY_MAX_LATE_DAYS` jours de retard), pas celui
 * de la saisie. Même clé de registre que Steam (le jour) : un seul booster par jour joué, quelle que soit l'origine ou le retard.
 */
export async function grantSessionPlayedBooster(
  userId: string, communityId: string | null, heldAt: Date, now: Date = new Date(),
): Promise<boolean> {
  const playedAt = sessionPlayedInstant(heldAt, now);
  if (!playedAt) return false;
  return grantDailyPlayBooster(userId, communityId, "SESSION_PLAYED", playedAt);
}

/**
 * +1 booster par soirée validée pour chaque joueur confirmé, idempotent par (soirée, membre). Même seuil que le bonus d'XP : moins
 * de 2 joueurs confirmés, rien. Branchée à `awardSessionValidatedBonus` (passage VOTING vers SCHEDULED). Pas de rattrapage.
 */
export async function grantSessionValidatedBoosters(
  session: { id: string; communityId: string | null }, participantIds: readonly string[], minParticipants: number, now: Date = new Date(),
): Promise<number> {
  if (!isTcgEnabled()) return 0;
  const unique = [...new Set(participantIds)];
  if (unique.length < minParticipants) return 0;
  let granted = 0;
  for (const userId of unique) {
    // Même règle que l'XP « soirée validée » (`xpWindowCap`) : au plus SESSION_VALIDATED_BONUS_DAILY_CAP par joueur sur 24 h
    // glissantes, comptés dans le registre. Le verrou `lockCommunityProgress` de grantBooster sérialise les octrois du membre.
    // Au-delà du plafond : pas de booster, sans erreur (la soirée, elle, est validée normalement). Un rejeu de la même soirée
    // reste idempotent (clé unique du registre), il n'est donc jamais compté deux fois.
    const underCap = async (tx: Tx, id: string) => {
      const scopedDb = scoped(tx, id);
      const recent = await scopedDb.boosterLedger.count({
        where: { communityId: id, userId, source: "SESSION_VALIDATED", createdAt: { gte: new Date(Date.now() - CREATE_SESSION_XP_WINDOW_MS) } },
      });
      return recent < SESSION_VALIDATED_BONUS_DAILY_CAP;
    };
    if (await grantBooster(userId, session.communityId, "SESSION_VALIDATED", session.id, now, underCap)) granted += 1;
  }
  return granted;
}

/**
 * Les branchements aux événements existants ne doivent jamais faire échouer l'événement lui-même (clôture de soirée, synchro
 * Steam) : l'erreur est journalisée (jamais avalée) et l'événement continue.
 */
export async function runTcgHook<T>(label: string, fallback: T, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    logger.error("tcg-booster", error, { hook: label });
    return fallback;
  }
}

export interface BoosterState {
  enabled: boolean;
  boosters: number;
  xpBalance: number;
  price: number;
  purchasedToday: number;
  dailyPurchaseCap: number;
}

export async function getBoosterState(userId: string, communityId: string | null, now: Date = new Date()): Promise<BoosterState> {
  const id = await statsCommunityIdForSession(communityId);
  const base = { price: BOOSTER_XP_PRICE, dailyPurchaseCap: BOOSTER_DAILY_PURCHASE_CAP };
  if (!isTcgEnabled()) return { enabled: false, boosters: 0, xpBalance: 0, purchasedToday: 0, ...base };
  return prisma.$transaction(async (tx) => {
    const scopedDb = scoped(tx, id);
    const [balance, stats, purchasedToday] = await Promise.all([
      scopedDb.boosterBalance.findUnique({ where: { communityId_userId: { communityId: id, userId } } }),
      scopedDb.communityMemberStats.findUnique({ where: { communityId_userId: { communityId: id, userId } }, select: { xpBalance: true } }),
      scopedDb.boosterLedger.count({ where: { communityId: id, userId, source: "XP_PURCHASE", dayKey: boosterDayKey(now) } }),
    ]);
    return { enabled: true, boosters: balance?.count ?? 0, xpBalance: stats?.xpBalance ?? 0, purchasedToday, ...base };
  });
}

/**
 * Achat d'un booster avec le SOLDE d'XP (`xpBalance`, jamais `xpLifetime` : dépenser ne ralentit jamais la progression, E01).
 * Atomique : ligne de stats verrouillée, solde vérifié puis débité, ledger XP, registre et stock de boosters dans la même transaction.
 */
export async function purchaseBooster(
  userId: string, communityId: string | null, now: Date = new Date(),
): Promise<BoosterResult<{ boosters: number; xpBalance: number }>> {
  if (!isTcgEnabled()) return { ok: false, error: NOT_OPEN };
  const id = await statsCommunityIdForSession(communityId);
  return prisma.$transaction(async (tx) => {
    if (!(await lockCommunityProgress(tx, id, userId))) return { ok: false as const, error: NOT_MEMBER };
    const scopedDb = scoped(tx, id);
    await scopedDb.communityMemberStats.createMany({ data: [{ communityId: id, userId }], skipDuplicates: true });
    await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${id} AND "userId" = ${userId} FOR UPDATE`;
    const dayKey = boosterDayKey(now);
    const today = await scopedDb.boosterLedger.count({ where: { communityId: id, userId, source: "XP_PURCHASE", dayKey } });
    if (today >= BOOSTER_DAILY_PURCHASE_CAP) {
      return { ok: false as const, error: `Limite atteinte : ${BOOSTER_DAILY_PURCHASE_CAP} ${plural(BOOSTER_DAILY_PURCHASE_CAP, "booster")} par jour. Reviens demain.` };
    }
    const purchaseId = randomUUID();
    const xpBalance = await spendXpBalance(tx, id, userId, BOOSTER_XP_PRICE, `tcg-booster:${purchaseId}`);
    if (xpBalance === null) {
      const stats = await scopedDb.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId: id, userId } }, select: { xpBalance: true } });
      return { ok: false as const, error: `Solde d'XP insuffisant : un booster coûte ${BOOSTER_XP_PRICE} XP, tu en as ${stats.xpBalance}.` };
    }
    await scopedDb.boosterLedger.create({ data: { communityId: id, userId, source: "XP_PURCHASE", sourceId: purchaseId, dayKey } });
    await scopedDb.boosterBalance.createMany({ data: [{ communityId: id, userId }], skipDuplicates: true });
    await scopedDb.boosterBalance.updateMany({ where: { communityId: id, userId }, data: { count: { increment: 1 } } });
    const balance = await scopedDb.boosterBalance.findUniqueOrThrow({ where: { communityId_userId: { communityId: id, userId } } });
    return { ok: true as const, boosters: balance.count, xpBalance };
  }, TX_OPTIONS);
}

export interface OpenedCard {
  cardId: string;
  code: string;
  name: string;
  rarity: CardRarity;
  /** Première copie de cette carte pour le membre. */
  isNew: boolean;
}

/**
 * Ouvre un booster : tirage de `BOOSTER_SIZE` cartes parmi les cartes ACTIVES et NON exclusives. Aucune carte tirable = refus avant tout débit.
 * Atomique : booster débité (jamais sous zéro, même en cas de double clic), cartes créditées, journal écrit, ou rien.
 */
export async function openBooster(
  userId: string, communityId: string | null, rng: Rng = secureRng,
): Promise<BoosterResult<{ cards: OpenedCard[]; boostersLeft: number }>> {
  if (!isTcgEnabled()) return { ok: false, error: NOT_OPEN };
  const id = await statsCommunityIdForSession(communityId);
  const result = await prisma.$transaction(async (tx) => {
    if (!(await lockCommunityProgress(tx, id, userId))) return { ok: false as const, error: NOT_MEMBER };
    const scopedDb = scoped(tx, id);
    // Même verrou que l'achat : les opérations d'un membre sont sérialisées, deux ouvertures simultanées ne lisent pas le même stock.
    await scopedDb.communityMemberStats.createMany({ data: [{ communityId: id, userId }], skipDuplicates: true });
    await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${id} AND "userId" = ${userId} FOR UPDATE`;
    // Les cartes exclusives (`metadata.exclusive === true`) ne sortent jamais d'un booster : filtre en mémoire, la convention
    // JSON n'ayant pas de colonne dédiée (même lecture que `isExclusiveCard`).
    const pool = (await tx.card.findMany({ where: { active: true }, select: { id: true, code: true, name: true, rarity: true, metadata: true } }))
      .filter((card) => !isExclusiveCard(card.metadata))
      .map(({ id: cardId, code, name, rarity }) => ({ id: cardId, code, name, rarity }));
    if (pool.length === 0) return { ok: false as const, error: "Aucune carte n'est disponible pour le moment : ton booster est conservé." };
    const debited = await scopedDb.boosterBalance.updateMany({ where: { communityId: id, userId, count: { gte: 1 } }, data: { count: { decrement: 1 } } });
    if (debited.count === 0) return { ok: false as const, error: "Tu n'as aucun booster à ouvrir." };

    const drawn = drawBooster(pool, rng);
    const tally = tallyDraw(drawn);
    const owned = await scopedDb.cardInventory.findMany({ where: { communityId: id, userId, cardId: { in: [...tally.keys()] } }, select: { cardId: true } });
    const ownedIds = new Set(owned.map((row) => row.cardId));
    for (const [cardId, quantity] of tally) {
      await scopedDb.cardInventory.upsert({
        where: { communityId_userId_cardId: { communityId: id, userId, cardId } },
        create: { communityId: id, userId, cardId, quantity },
        update: { quantity: { increment: quantity } },
      });
    }
    const seen = new Set(ownedIds);
    const cards: OpenedCard[] = drawn.map((card) => {
      const isNew = !seen.has(card.id);
      seen.add(card.id);
      return { cardId: card.id, code: card.code, name: card.name, rarity: card.rarity, isNew };
    });
    await scopedDb.boosterOpening.create({ data: { communityId: id, userId, cards: drawn.map((c) => ({ cardId: c.id, code: c.code, rarity: c.rarity })) } });
    const left = await scopedDb.boosterBalance.findUniqueOrThrow({ where: { communityId_userId: { communityId: id, userId } } });
    return { ok: true as const, cards, boostersLeft: left.count };
  }, TX_OPTIONS);
  // R08 : ouverture réussie et validée (un refus ne compte pas) ; une ouverture = un booster, jamais rejouée.
  if (result.ok) await trackMissionProgress("booster-opened", userId, id, "BOOSTER_OPENED", 1);
  return result;
}
