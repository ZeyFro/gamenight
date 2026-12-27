import type { CardRarity, CardTradeReportReason, CardTradeStatus, Prisma } from "@prisma/client";
import { getSoleAdminId } from "@/lib/admin-revocation";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { listFriendIds } from "@/lib/friends";
import { friendPairKey } from "@/lib/friends-rules";
import { nextParisMidnight } from "@/lib/paris-reset";
import { prisma } from "@/lib/prisma";
import { profileVisibilityWhere } from "@/lib/profile-visibility";
import type { SessionMember } from "@/lib/session-member";
import { checkSharedRateLimit } from "@/lib/shared-rate-limit";
import { setCodesOfGame } from "@/lib/tcg/album-game-rules";
import { pickIndex, type Rng } from "@/lib/tcg/booster-rules";
import { secureRng } from "@/lib/tcg/booster-service";
import { CARD_VIEW_SELECT, readCardFace, toCardView, type CardView } from "@/lib/tcg/card-view";
import { isCardTradesActive } from "@/lib/tcg/config";
import { hasDrawableCard } from "@/lib/tcg/drawable-cards";
import { ENGAGED_REFUSAL, TRADE_DAILY_CAP, spareCopies } from "@/lib/tcg/duplicate-rules";
import {
  NOT_MEMBER, OFFER_GONE, PARTNER_NOT_MEMBER, Refusal, executeCardTrade, lockMember, refusable, tradesDoneToday, type DuplicateResult,
} from "@/lib/tcg/duplicate-service";
import { NOT_OWNED_CARD } from "@/lib/tcg/owned-card";
import { cancelPendingTrades, engagedByCard, openOffer, tradeBlocker } from "@/lib/tcg/trade-engagement";
import { TRADE_OFFERS_PER_DAY, TRADE_OFFER_DAYS, TRADE_PENDING_MAX, matchFriend, tradableFor, type StockCard, type TradeMatch } from "@/lib/tcg/trade-rules";

/**
 * Offres d'échange entre amis (T04 / T05, docs/CARTES_ECHANGES.md). SANS EFFET tant que `isCardTradesActive()` est faux.
 *
 * Une carte que le joueur n'a pas ne sort JAMAIS d'ici : jeu et rareté seulement (`TradeCard`). Il choisit donc un jeu et une rareté, et le
 * serveur tire la carte parmi les doublons de l'ami qui lui manquent, comme pour la fabrication au hasard. L'ami, lui, voit laquelle il donne.
 *
 * Concurrence : proposer verrouille le membre (comme le recyclage et le boost, donc un doublon n'est jamais promis deux fois) puis lit
 * l'amitié `FOR SHARE` ; retirer un ami ou bloquer verrouille cette même ligne AVANT d'annuler les offres. Accepter passe par
 * `executeCardTrade`, qui prend l'offre par une mise à jour conditionnelle : un double clic n'échange qu'une fois.
 */

const NOT_OPEN = "Les échanges ne sont pas encore ouverts.";
const TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };
const DAY_MS = 86_400_000;
type Tx = Prisma.TransactionClient;

function scoped(db: Tx, communityId: string) {
  return scopedTransactionPrisma(db, { communityIds: [communityId], includesDefault: false });
}

/** Cartes échangeables possédées par chaque membre, doublons promis déduits. */
async function readStocks(db: Tx, communityId: string, userIds: string[]): Promise<Map<string, StockCard[]>> {
  const scopedDb = scoped(db, communityId);
  const [rows, cards, engaged] = await Promise.all([
    scopedDb.cardInventory.findMany({ where: { communityId, userId: { in: userIds }, quantity: { gt: 0 }, card: { active: true } }, select: { userId: true, cardId: true, quantity: true } }),
    db.card.findMany({ where: { active: true }, select: { id: true, setCode: true, rarity: true, metadata: true } }),
    engagedByCard(communityId, userIds, db),
  ]);
  const catalogue = new Map(cards.map(({ id, setCode, rarity, metadata }) => {
    const { game, exclusive } = readCardFace(metadata);
    return [id, { setCode, rarity, game, exclusive }] as const;
  }));
  const stocks = new Map<string, StockCard[]>(userIds.map((id) => [id, []]));
  for (const { userId, cardId, quantity } of rows) {
    const card = catalogue.get(cardId);
    if (!card || card.exclusive) continue;
    stocks.get(userId)?.push({ cardId, setCode: card.setCode, game: card.game, rarity: card.rarity, spare: spareCopies(quantity, engaged.get(userId)?.get(cardId)) });
  }
  return stocks;
}

// ─── Lecture ───

/** `null` = carte jamais vue : ni nom, ni image, ni identifiant. */
export interface TradeCard {
  rarity: CardRarity;
  game: string;
  card: CardView | null;
}

export interface TradePlayer {
  userId: string;
  name: string;
  avatar: string | null;
}

export interface TradeOffer {
  id: string;
  friend: TradePlayer;
  mine: boolean;
  give: TradeCard;
  receive: TradeCard;
  status: CardTradeStatus | "EXPIRED";
  createdAt: Date;
  expiresAt: Date;
  /** J'ai déjà signalé cet échange. */
  reported: boolean;
  /** L'autre est la seule personne admin : elle ne lira pas un signalement qui la vise, et personne d'autre ne le peut. */
  soleAdmin: boolean;
}

export interface TradeFriend extends TradePlayer, TradeMatch {
  /** Une offre en attente lui est déjà envoyée. */
  pending: boolean;
}

export interface TradeScreen {
  dailyCap: number;
  leftToday: number;
  resetsAt: Date;
  pendingMax: number;
  received: TradeOffer[];
  sent: TradeOffer[];
  /** Les 10 dernières offres closes. */
  history: TradeOffer[];
  /** « Ça colle » d'abord. */
  friends: TradeFriend[];
  /** Mes doublons libres et échangeables. */
  duplicates: (CardView & { spare: number })[];
  blocked: TradePlayer[];
  /** Au moins une carte peut sortir d'un booster : sinon l'écran n'invite pas à en ouvrir un. */
  cardsAvailable: boolean;
}

const PLAYER = { select: { id: true, discordName: true, discordAvatar: true } } as const;
const toPlayer = (user: { id: string; discordName: string; discordAvatar: string | null }): TradePlayer => ({ userId: user.id, name: user.discordName, avatar: user.discordAvatar });

export async function readTrades({ userId, communityId }: SessionMember, now: Date = new Date()): Promise<TradeScreen> {
  const scopedDb = scoped(prisma, communityId);
  const mine = { communityId, OR: [{ initiatorId: userId }, { partnerId: userId }] };
  const include = {
    initiator: PLAYER, partner: PLAYER, offeredCard: { select: CARD_VIEW_SELECT }, requestedCard: { select: CARD_VIEW_SELECT },
    reports: { where: { reporterId: userId }, select: { id: true } },
  } as const;
  // Une offre reçue d'un profil masqué ne peut pas être acceptée : elle n'apparaît pas. Celle que je lui ai envoyée reste, pour l'annuler.
  const visibleOpen = { communityId, OR: [{ initiatorId: userId }, { partnerId: userId, initiator: profileVisibilityWhere() }] };
  const [open, closed, blocks, friendIds, done, soleAdminId, cardsAvailable] = await Promise.all([
    scopedDb.cardTrade.findMany({ where: { ...visibleOpen, ...openOffer(now) }, orderBy: { createdAt: "desc" }, include }),
    scopedDb.cardTrade.findMany({ where: { ...mine, NOT: openOffer(now) }, orderBy: { createdAt: "desc" }, take: 10, include }),
    prisma.userBlock.findMany({ where: { OR: [{ blockerId: userId }, { blockedId: userId }] }, select: { blockerId: true, blockedId: true, blocked: PLAYER } }),
    listFriendIds(userId),
    tradesDoneToday(userId, now.getTime()),
    getSoleAdminId(),
    hasDrawableCard(prisma),
  ]);
  const cut = new Set(blocks.flatMap((row) => [row.blockerId, row.blockedId]));
  const friends = await prisma.user.findMany({
    where: { id: { in: friendIds.filter((id) => !cut.has(id)) }, memberships: { some: { communityId, status: "ACTIVE" } }, ...profileVisibilityWhere() }, ...PLAYER, orderBy: { discordName: "asc" },
  });
  const [stocks, owned] = await Promise.all([
    readStocks(prisma, communityId, [userId, ...friends.map((friend) => friend.id)]),
    scopedDb.cardInventory.findMany({ where: { communityId, userId, quantity: { gt: 0 } }, select: { cardId: true } }),
  ]);
  const ownedIds = new Set(owned.map((row) => row.cardId));
  const spares = new Map((stocks.get(userId) ?? []).filter((card) => card.spare > 0).map((card) => [card.cardId, card.spare]));
  const duplicates = await prisma.card.findMany({ where: { id: { in: [...spares.keys()] } }, select: CARD_VIEW_SELECT, orderBy: [{ rarity: "desc" }, { code: "asc" }] });

  const tradeCard = (row: Parameters<typeof toCardView>[0]): TradeCard => {
    const card = toCardView(row);
    return { rarity: card.rarity, game: card.game ?? "Autres cartes", card: ownedIds.has(card.cardId) ? card : null };
  };
  const toOffer = (row: (typeof open)[number]): TradeOffer => {
    const isMine = row.initiatorId === userId;
    return {
      id: row.id, mine: isMine, friend: toPlayer(isMine ? row.partner : row.initiator),
      give: tradeCard(isMine ? row.offeredCard : row.requestedCard), receive: tradeCard(isMine ? row.requestedCard : row.offeredCard),
      status: row.status === "PENDING" && row.expiresAt <= now ? "EXPIRED" : row.status,
      createdAt: row.createdAt, expiresAt: row.expiresAt, reported: row.reports.length > 0,
      soleAdmin: soleAdminId === (isMine ? row.partnerId : row.initiatorId),
    };
  };
  const sent = open.filter((row) => row.initiatorId === userId);
  const pendingWith = new Set(sent.map((row) => row.partnerId));
  return {
    cardsAvailable,
    dailyCap: TRADE_DAILY_CAP, leftToday: TRADE_DAILY_CAP - done, resetsAt: nextParisMidnight(now), pendingMax: TRADE_PENDING_MAX,
    received: open.filter((row) => row.partnerId === userId).map(toOffer),
    sent: sent.map(toOffer),
    history: closed.map(toOffer),
    friends: friends.map((friend) => ({ ...toPlayer(friend), ...matchFriend(stocks.get(userId) ?? [], stocks.get(friend.id) ?? []), pending: pendingWith.has(friend.id) }))
      .sort((a, b) => Number(b.rarities.length > 0) - Number(a.rarities.length > 0)),
    duplicates: duplicates.map((card) => ({ ...toCardView(card), spare: spares.get(card.id) ?? 0 })),
    blocked: blocks.filter((row) => row.blockerId === userId).map((row) => toPlayer(row.blocked)),
  };
}

// ─── Offres ───

export interface TradeProposal {
  friendId: string;
  /** Ce que je veux : une carte de ce jeu (`TradeWish.gameKey`) et de cette rareté, parmi celles qui me manquent. */
  gameKey: string;
  rarity: CardRarity;
  offeredCardId: string;
}

export async function proposeTrade(
  { userId, communityId }: SessionMember, { friendId, gameKey, rarity, offeredCardId }: TradeProposal, now: Date = new Date(), rng: Rng = secureRng,
): Promise<DuplicateResult<{ tradeId: string }>> {
  if (!isCardTradesActive()) return { ok: false, error: NOT_OPEN };
  if (friendId === userId) return { ok: false, error: "Tu ne peux pas échanger avec toi-même." };
  return refusable(() => prisma.$transaction(async (tx) => {
    if (!(await lockMember(tx, communityId, userId))) throw new Refusal(NOT_MEMBER);
    const blocker = await tradeBlocker(tx, userId, friendId);
    if (blocker) throw new Refusal(blocker);
    if (!(await tx.membership.count({ where: { communityId, userId: friendId, status: "ACTIVE" } }))) throw new Refusal(PARTNER_NOT_MEMBER);

    const scopedDb = scoped(tx, communityId);
    const pending = await scopedDb.cardTrade.findMany({ where: { communityId, initiatorId: userId, ...openOffer(now) }, select: { partnerId: true } });
    if (pending.some((row) => row.partnerId === friendId)) throw new Refusal("Tu as déjà une offre en attente avec cet ami.");
    if (pending.length >= TRADE_PENDING_MAX) throw new Refusal(`Tu as déjà ${TRADE_PENDING_MAX} offres en attente. Annule-en une ou attends une réponse.`);

    const stocks = await readStocks(tx, communityId, [userId, friendId]);
    const [mine, theirs] = [stocks.get(userId) ?? [], stocks.get(friendId) ?? []];
    const offered = mine.find((card) => card.cardId === offeredCardId);
    if (!offered) {
      const owned = await scopedDb.cardInventory.count({ where: { communityId, userId, cardId: offeredCardId, quantity: { gt: 0 } } });
      throw new Refusal(owned ? "Cette carte ne s'échange pas : elle est exclusive ou n'est plus au catalogue." : NOT_OWNED_CARD);
    }
    if (offered.rarity !== rarity) throw new Refusal("Un échange se fait carte contre carte de même rareté.");
    if (offered.spare < 1) {
      const { quantity } = await scopedDb.cardInventory.findUniqueOrThrow({ where: { communityId_userId_cardId: { communityId, userId, cardId: offeredCardId } }, select: { quantity: true } });
      throw new Refusal(spareCopies(quantity) > 0 ? ENGAGED_REFUSAL : "Tu ne peux céder qu'un doublon : le dernier exemplaire d'une carte est conservé.");
    }
    const setCodes = setCodesOfGame(gameKey);
    const candidates = tradableFor(theirs, mine).filter((card) => card.rarity === rarity && setCodes.includes(card.setCode));
    if (candidates.length === 0) throw new Refusal("Ton ami n'a plus de doublon qui te manque dans ce jeu et cette rareté.");
    // Compté en dernier, dans la transaction : un refus ne consomme rien.
    if (!(await checkSharedRateLimit(userId, "cardTradeOffer", { limit: TRADE_OFFERS_PER_DAY, windowMs: DAY_MS }, now.getTime(), tx))) {
      throw new Refusal(`Limite atteinte : ${TRADE_OFFERS_PER_DAY} offres par jour. Reviens demain.`);
    }
    const { id } = await scopedDb.cardTrade.create({
      data: {
        communityId, initiatorId: userId, partnerId: friendId, offeredCardId, requestedCardId: candidates[pickIndex(candidates.length, rng)].cardId, rarity,
        createdAt: now, expiresAt: new Date(now.getTime() + TRADE_OFFER_DAYS * DAY_MS),
      },
      select: { id: true },
    });
    return { ok: true as const, tradeId: id };
  }, TX_OPTIONS));
}

/** Seul le destinataire accepte. Amitié, blocage, profils masqués, adhésions, doublons et plafonds des deux joueurs sont tous revérifiés. */
export async function acceptTrade({ userId, communityId }: SessionMember, tradeId: string, now: Date = new Date()): Promise<DuplicateResult<{ card: CardView }>> {
  if (!isCardTradesActive()) return { ok: false, error: NOT_OPEN };
  const where = { id: tradeId, communityId, partnerId: userId, ...openOffer(now) };
  const claimed = async (scopedDb: Tx) => (await scopedDb.cardTrade.updateMany({ where, data: { status: "ACCEPTED", respondedAt: now } })).count === 1;
  const scopedDb = scoped(prisma, communityId);
  const offer = await scopedDb.cardTrade.findFirst({ where });
  if (!offer) return { ok: false, error: OFFER_GONE };
  const { initiatorId, offeredCardId, requestedCardId } = offer;
  // Amitié retirée puis refaite pendant que les échanges étaient éteints : l'offre d'avant n'a pas été annulée, elle l'est ici.
  const friendship = await prisma.friendship.findUnique({ where: { pairKey: friendPairKey(initiatorId, userId) }, select: { respondedAt: true } });
  if (friendship?.respondedAt && friendship.respondedAt > offer.createdAt) {
    await scopedDb.cardTrade.updateMany({ where, data: { status: "CANCELLED", respondedAt: now } });
    return { ok: false, error: OFFER_GONE };
  }
  const result = await executeCardTrade({
    initiatorId, partnerId: userId, communityId, offeredCardId, requestedCardId, now: now.getTime(),
    claim: (tx, id) => claimed(scoped(tx, id)),
  });
  if (!result.ok) return result;
  return { ok: true, card: toCardView(await prisma.card.findUniqueOrThrow({ where: { id: offeredCardId }, select: CARD_VIEW_SELECT })) };
}

/** Ferme une offre en attente : refusée par le destinataire, annulée par l'initiateur. */
export async function closeTrade({ userId, communityId }: SessionMember, tradeId: string, now: Date = new Date()): Promise<DuplicateResult<{ status: CardTradeStatus }>> {
  if (!isCardTradesActive()) return { ok: false, error: NOT_OPEN };
  const scopedDb = scoped(prisma, communityId);
  for (const [side, status] of [["partnerId", "DECLINED"], ["initiatorId", "CANCELLED"]] as const) {
    const closed = await scopedDb.cardTrade.updateMany({ where: { id: tradeId, communityId, [side]: userId, ...openOffer(now) }, data: { status, respondedAt: now } });
    if (closed.count === 1) return { ok: true, status };
  }
  return { ok: false, error: OFFER_GONE };
}

// ─── Blocage et signalement ───

/** Bloque un membre du serveur (ou une personne avec qui un échange a existé). L'amitié reste ; la personne n'est pas prévenue. */
export async function blockPlayer({ userId, communityId }: SessionMember, targetId: string): Promise<DuplicateResult<object>> {
  if (!isCardTradesActive()) return { ok: false, error: NOT_OPEN };
  if (targetId === userId) return { ok: false, error: "Tu ne peux pas te bloquer toi-même." };
  if (!(await prisma.membership.count({ where: { communityId, userId: targetId } }))) return { ok: false, error: "Ce joueur est introuvable." };
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Friendship" WHERE "pairKey" = ${friendPairKey(userId, targetId)} FOR UPDATE`;
    await tx.userBlock.createMany({ data: [{ blockerId: userId, blockedId: targetId }], skipDuplicates: true });
    await cancelPendingTrades(tx, userId, targetId);
  }, TX_OPTIONS);
  return { ok: true };
}

export async function unblockPlayer({ userId }: SessionMember, targetId: string): Promise<DuplicateResult<object>> {
  if (!isCardTradesActive()) return { ok: false, error: NOT_OPEN };
  await prisma.userBlock.deleteMany({ where: { blockerId: userId, blockedId: targetId } });
  return { ok: true };
}

/** Signalement privé, par l'un des deux participants, quel que soit l'état de l'offre. L'autre n'est pas prévenu. */
export async function reportTrade(
  { userId, communityId }: SessionMember, { tradeId, reason, note }: { tradeId: string; reason: CardTradeReportReason; note: string },
): Promise<DuplicateResult<object>> {
  if (!isCardTradesActive()) return { ok: false, error: NOT_OPEN };
  const scopedDb = scoped(prisma, communityId);
  if (!(await scopedDb.cardTrade.count({ where: { id: tradeId, communityId, OR: [{ initiatorId: userId }, { partnerId: userId }] } }))) return { ok: false, error: "Cet échange est introuvable." };
  const { count } = await scopedDb.cardTradeReport.createMany({ data: [{ communityId, tradeId, reporterId: userId, reason, note: note || null }], skipDuplicates: true });
  return count === 1 ? { ok: true } : { ok: false, error: "Tu as déjà signalé cet échange." };
}

/** Un admin joue aussi : un signalement qui le vise (il est dans l'échange, sans en être l'auteur) n'existe pas pour lui. */
function readableBy(adminId: string) {
  return { closedAt: null, OR: [{ reporterId: adminId }, { trade: { initiatorId: { not: adminId }, partnerId: { not: adminId } } }] };
}

/** Signalements ouverts que `adminId` peut lire, du plus ancien au plus récent, tous serveurs. L'appelant a vérifié `requireAdmin`. */
export async function listOpenTradeReports(adminId: string) {
  const scopedDb = scopedTransactionPrisma(prisma, null);
  return scopedDb.cardTradeReport.findMany({
    where: readableBy(adminId), orderBy: { createdAt: "asc" }, take: 100,
    select: {
      id: true, reason: true, note: true, createdAt: true, reporterId: true,
      trade: { select: { status: true, rarity: true, createdAt: true, initiatorId: true, initiator: { select: { discordName: true } }, partner: { select: { discordName: true } }, offeredCard: { select: { metadata: true } }, requestedCard: { select: { metadata: true } } } },
    },
  });
}

/** `false` si le signalement n'existe pas, est déjà classé ou vise `adminId`. */
export async function closeTradeReport(reportId: string, adminId: string, now: Date = new Date()): Promise<boolean> {
  const scopedDb = scopedTransactionPrisma(prisma, null);
  return (await scopedDb.cardTradeReport.updateMany({ where: { id: reportId, ...readableBy(adminId) }, data: { closedAt: now } })).count === 1;
}
