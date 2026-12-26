import type { CardRarity, GameDuel, Prisma } from "@prisma/client";
import { randomInt } from "node:crypto";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { DAILY_CREATION_WINDOW_MS } from "@/lib/creation-quota";
import { friendPairKey, isFriendsEnabled } from "@/lib/friends-rules";
import { lockCommunityProgress } from "@/lib/member-stats";
import { prisma } from "@/lib/prisma";
import type { SessionMember } from "@/lib/session-member";
import { checkSharedRateLimit } from "@/lib/shared-rate-limit";
import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";
import { CARD_VIEW_SELECT, toCardView, type CardView } from "@/lib/tcg/card-view";
import { CARDS_SOON } from "@/lib/tcg/booster-rules";
import { isTcgEnabled } from "@/lib/tcg/config";
import { isMiniGamesEnabled } from "./config";
import { visiblePlayers, type Player } from "./players";
import { DUEL_DAILY_LIMIT, DUEL_HAND_SIZE, duelResult, type RoundWinner } from "./rules";

/**
 * Duel de cartes entre deux membres du même serveur. Rien n'est mis en jeu : les inventaires sont seulement LUS. La main adverse ne
 * quitte le serveur qu'une fois le duel fini, et le nom ou l'image d'une carte adverse seulement si le lecteur la possède déjà.
 * Appelé après contrôle de la session : `member` est un membre ACTIF déjà vérifié.
 */

const scoped = (db: Prisma.TransactionClient | typeof prisma, communityId: string) =>
  scopedTransactionPrisma(db, { communityIds: [communityId], includesDefault: false });

type Outcome = { ok: true } | { ok: false; error: string };
const refused = (error: string) => ({ ok: false as const, error });
const CLOSED = "Cette fonction n'est pas encore ouverte.";
const GONE = "Ce duel n'est plus en cours.";

/** Le duel a besoin des cartes : TCG ouvert et au moins une carte active au catalogue. */
export async function duelAvailable(): Promise<boolean> {
  return isTcgEnabled() && (await prisma.card.count({ where: { active: true } })) > 0;
}

async function ownedCardIds(db: Prisma.TransactionClient | typeof prisma, communityId: string, userId: string) {
  const scopedDb = scoped(db, communityId);
  return scopedDb.cardInventory.findMany({
    where: { communityId, userId, quantity: { gt: 0 }, card: { active: true } },
    select: { cardId: true, card: { select: { rarity: true } } },
  });
}

function drawHand(owned: { cardId: string; card: { rarity: CardRarity } }[]) {
  const pool = [...owned];
  return Array.from({ length: DUEL_HAND_SIZE }, () => pool.splice(randomInt(pool.length), 1)[0]);
}

/**
 * Une main ne se retire pas en annulant : si le dernier duel de la paire a été annulé ou refusé aujourd'hui (heure de Paris), chacun
 * reprend la même. À appeler sous le verrou de la paire.
 */
async function handsToKeep(tx: Prisma.TransactionClient, { userId, communityId }: SessionMember, opponentId: string, now: Date) {
  const scopedDb = scoped(tx, communityId);
  const last = await scopedDb.gameDuel.findFirst({
    where: { communityId, OR: [{ challengerId: userId, opponentId }, { challengerId: opponentId, opponentId: userId }] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  if (last?.status !== "CANCELLED" || getTowerParisDayKey(last.createdAt) !== getTowerParisDayKey(now)) return null;
  const challenger = { hand: last.challengerHand, rarities: last.challengerRarities };
  const opponent = { hand: last.opponentHand, rarities: last.opponentRarities };
  return last.challengerId === userId ? { mine: challenger, theirs: opponent } : { mine: opponent, theirs: challenger };
}

const asHand = (cards: ReturnType<typeof drawHand>) => ({ hand: cards.map((c) => c.cardId), rarities: cards.map((c) => c.card.rarity as string) });

/** Avec les amitiés ouvertes, on ne défie que ses amis. */
async function friendIds(userId: string): Promise<Set<string> | null> {
  if (!isFriendsEnabled()) return null;
  const rows = await prisma.friendship.findMany({
    where: { status: "ACCEPTED", OR: [{ requesterId: userId }, { addresseeId: userId }] },
    select: { requesterId: true, addresseeId: true },
  });
  return new Set(rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId)));
}

export async function createDuel(member: SessionMember, opponentId: string, now = new Date()): Promise<Outcome> {
  const { userId, communityId } = member;
  if (!isMiniGamesEnabled()) return refused(CLOSED);
  if (!(await duelAvailable())) return refused(CARDS_SOON);
  const friends = await friendIds(userId);
  const unreachable = "Ce pote n'est pas disponible pour un duel.";
  if (opponentId === userId || (friends && !friends.has(opponentId))) return refused(unreachable);
  const visible = await visiblePlayers(communityId, [opponentId, userId]);
  if (!visible.has(opponentId)) return refused(unreachable);
  // L'adversaire ne verrait pas le duel d'un profil masqué : il resterait en cours sans que personne puisse le jouer.
  if (!visible.has(userId)) return refused("Ton profil est masqué : rends-le visible pour défier un pote.");
  const openKey = `${communityId}:${friendPairKey(userId, opponentId)}`;
  const alreadyOpen = "Vous avez déjà un duel en cours.";
  try {
    return await prisma.$transaction(async (tx) => {
      // Les deux appartenances sont tenues jusqu'à l'écriture : un compte supprimé au même instant ne laisse pas de duel derrière lui.
      if (!(await lockCommunityProgress(tx, communityId, userId)) || !(await lockCommunityProgress(tx, communityId, opponentId))) return refused(unreachable);
      const scopedDb = scoped(tx, communityId);
      // Verrou de la paire : une relance attend la fin d'une autre avant de lire le dernier duel, sinon elle tirerait une nouvelle main.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`mini-duel:${openKey}`}, 0))`;
      if (await scopedDb.gameDuel.count({ where: { communityId, openKey } })) return refused(alreadyOpen);
      const mine = await ownedCardIds(tx, communityId, userId);
      if (mine.length < DUEL_HAND_SIZE) return refused(`Il te faut ${DUEL_HAND_SIZE} cartes différentes pour jouer un duel.`);
      const theirs = await ownedCardIds(tx, communityId, opponentId);
      if (theirs.length < DUEL_HAND_SIZE) return refused(`Ce pote n'a pas encore ${DUEL_HAND_SIZE} cartes différentes.`);
      const allowed = await checkSharedRateLimit(userId, "dailyGameDuel", { limit: DUEL_DAILY_LIMIT, windowMs: DAILY_CREATION_WINDOW_MS }, Date.now(), tx);
      if (!allowed) return refused(`Tu as lancé ${DUEL_DAILY_LIMIT} duels aujourd'hui : reviens demain.`);
      const hands = (await handsToKeep(tx, member, opponentId, now)) ?? { mine: asHand(drawHand(mine)), theirs: asHand(drawHand(theirs)) };
      await scopedDb.gameDuel.create({
        data: {
          communityId, challengerId: userId, opponentId, openKey, createdAt: now,
          challengerHand: hands.mine.hand, challengerRarities: hands.mine.rarities, challengerOrder: [],
          opponentHand: hands.theirs.hand, opponentRarities: hands.theirs.rarities, opponentOrder: [],
        },
      });
      return { ok: true as const };
    });
  } catch (error) {
    // Deux lancements au même instant : la contrainte unique sur openKey n'en laisse passer qu'un (la transaction perdante est annulée).
    if ((error as { code?: string }).code === "P2002") return refused(alreadyOpen);
    throw error;
  }
}

/** Verrouille le duel en cours d'un participant : deux envois simultanés passent l'un après l'autre. */
async function lockDuel(tx: Prisma.TransactionClient, { userId, communityId }: SessionMember, duelId: string): Promise<GameDuel | null> {
  await tx.$queryRaw`SELECT id FROM "GameDuel" WHERE id = ${duelId} AND "communityId" = ${communityId} FOR UPDATE`;
  return scoped(tx, communityId).gameDuel.findFirst({
    where: { id: duelId, communityId, status: "PENDING", OR: [{ challengerId: userId }, { opponentId: userId }] },
  });
}

/** Choisit (une seule fois) l'ordre dans lequel jouer sa main. Quand les deux ont choisi, le duel est fini. */
export async function playDuel(member: SessionMember, duelId: string, order: number[], now = new Date()): Promise<Outcome> {
  if (!isMiniGamesEnabled()) return refused(CLOSED);
  if (!(await duelAvailable())) return refused(CARDS_SOON);
  const { userId, communityId } = member;
  return prisma.$transaction(async (tx) => {
    const duel = await lockDuel(tx, member, duelId);
    if (!duel) return refused(GONE);
    const challenger = duel.challengerId === userId;
    const otherId = challenger ? duel.opponentId : duel.challengerId;
    if (!(await visiblePlayers(communityId, [otherId], tx)).has(otherId)) return refused(GONE);
    if ((challenger ? duel.challengerOrder : duel.opponentOrder).length > 0) return refused("Tu as déjà choisi ton ordre.");
    const done = (challenger ? duel.opponentOrder : duel.challengerOrder).length > 0;
    await scoped(tx, communityId).gameDuel.update({
      where: { id: duelId, communityId },
      data: { ...(challenger ? { challengerOrder: order } : { opponentOrder: order }), ...(done ? { status: "DONE", openKey: null, finishedAt: now } : {}) },
    });
    return { ok: true as const };
  });
}

/** Annuler (celui qui lance) ou refuser (celui qui reçoit), tant que le duel n'est pas fini. */
export async function cancelDuel(member: SessionMember, duelId: string, now = new Date()): Promise<Outcome> {
  if (!isMiniGamesEnabled()) return refused(CLOSED);
  return prisma.$transaction(async (tx) => {
    if (!(await lockDuel(tx, member, duelId))) return refused(GONE);
    await scoped(tx, member.communityId).gameDuel.update({ where: { id: duelId, communityId: member.communityId }, data: { status: "CANCELLED", openKey: null, finishedAt: now } });
    return { ok: true as const };
  });
}

/** Carte adverse : sa rareté seule si le lecteur ne la possède pas (les cartes manquantes ne sont jamais révélées). */
export type OpponentCard = CardView | { rarity: CardRarity };

export interface PendingDuel {
  id: string;
  other: Player;
  mine: boolean;
  hand: CardView[];
  played: boolean;
  otherPlayed: boolean;
}

export interface FinishedDuel {
  id: string;
  other: Player;
  result: "won" | "lost" | "draw";
  rounds: { mine: CardView; theirs: OpponentCard; result: "won" | "lost" | "draw" }[];
}

export interface DuelScreen {
  available: boolean;
  /** Cartes actives différentes possédées, plafonné à la taille d'une main. */
  enoughCards: boolean;
  opponents: Player[];
  pending: PendingDuel[];
  finished: FinishedDuel[];
}

export const FINISHED_DUELS_SHOWN = 10;

export async function readDuels({ userId, communityId }: SessionMember): Promise<DuelScreen> {
  if (!(await duelAvailable())) return { available: false, enoughCards: false, opponents: [], pending: [], finished: [] };
  const scopedDb = scoped(prisma, communityId);
  const where = { communityId, OR: [{ challengerId: userId }, { opponentId: userId }] };
  const [players, friends, owned, open, done] = await Promise.all([
    visiblePlayers(communityId),
    friendIds(userId),
    ownedCardIds(prisma, communityId, userId),
    scopedDb.gameDuel.findMany({ where: { ...where, status: "PENDING" }, orderBy: { createdAt: "desc" } }),
    scopedDb.gameDuel.findMany({ where: { ...where, status: "DONE" }, orderBy: { finishedAt: "desc" }, take: FINISHED_DUELS_SHOWN }),
  ]);
  const side = (duel: GameDuel) => {
    const challenger = duel.challengerId === userId;
    return {
      challenger,
      otherId: challenger ? duel.opponentId : duel.challengerId,
      hand: challenger ? duel.challengerHand : duel.opponentHand,
      order: challenger ? duel.challengerOrder : duel.opponentOrder,
      theirHand: challenger ? duel.opponentHand : duel.challengerHand,
      theirOrder: challenger ? duel.opponentOrder : duel.challengerOrder,
    };
  };
  // Seules les cartes de MA main, et celles des mains adverses des duels FINIS, sont lues.
  const ids = [...open.flatMap((d) => side(d).hand), ...done.flatMap((d) => [...side(d).hand, ...side(d).theirHand])];
  const cards = new Map((await prisma.card.findMany({ where: { id: { in: ids } }, select: CARD_VIEW_SELECT })).map((c) => [c.id, toCardView(c)]));
  const ownedNow = new Set(
    (await scopedDb.cardInventory.findMany({ where: { communityId, userId, quantity: { gt: 0 }, cardId: { in: ids } }, select: { cardId: true } })).map((r) => r.cardId),
  );

  const pending = open.flatMap((duel): PendingDuel[] => {
    const s = side(duel);
    const other = players.get(s.otherId);
    if (!other) return [];
    return [{ id: duel.id, other, mine: s.challenger, hand: s.hand.map((id) => cards.get(id)!), played: s.order.length > 0, otherPlayed: s.theirOrder.length > 0 }];
  });
  const finished = done.flatMap((duel): FinishedDuel[] => {
    const s = side(duel);
    const other = players.get(s.otherId);
    if (!other) return [];
    const result = duelResult({ rarities: duel.challengerRarities as CardRarity[], order: duel.challengerOrder }, { rarities: duel.opponentRarities as CardRarity[], order: duel.opponentOrder });
    const me = (winner: RoundWinner): FinishedDuel["result"] => (winner === "draw" ? "draw" : (winner === "challenger") === s.challenger ? "won" : "lost");
    const theirRarities = (s.challenger ? duel.opponentRarities : duel.challengerRarities) as CardRarity[];
    const rounds = result.rounds.map((winner, i) => {
      const slot = s.theirOrder[i];
      const theirId = s.theirHand[slot];
      return { mine: cards.get(s.hand[s.order[i]])!, theirs: ownedNow.has(theirId) ? cards.get(theirId)! : { rarity: theirRarities[slot] }, result: me(winner) };
    });
    return [{ id: duel.id, other, result: me(result.winner), rounds }];
  });

  const busy = new Set(open.map((d) => side(d).otherId));
  const opponents = [...players.values()]
    .filter((p) => p.id !== userId && !busy.has(p.id) && (!friends || friends.has(p.id)))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return { available: true, enoughCards: owned.length >= DUEL_HAND_SIZE, opponents, pending, finished };
}
