import type { BadgeRarity, CardRarity } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { nextParisMidnight } from "@/lib/paris-reset";
import { PROFILE_COSMETICS, type ProfileCosmeticKind } from "@/lib/profile-cosmetics";
import { isEntitlementActive } from "@/lib/profile-customization";
import type { SessionMember } from "@/lib/session-member";
import { XP_BOOST_BY_RARITY, XP_BOOST_DAILY_CAP } from "@/lib/tcg/config";
import { ALBUM_BADGE_WHERE, albumMarkerKey, isAlbumReward, trySyncAlbumRewards } from "@/lib/tcg/album-reward-service";
import { ALBUM_RARITY_ORDER, compareAlbumEntries } from "@/lib/tcg/album-rules";
import { albumGameKey, buildAlbumGames, setCodesOfGame, sumAlbumGames, sumMissingExclusive, type AlbumCount, type AlbumGame, type AlbumRarityCount, type OwnedCount } from "@/lib/tcg/album-game-rules";
import { BOOSTER_RARITY_WEIGHTS, BOOSTER_SIZE, BOOSTER_WEIGHT_TOTAL, CARDS_SOON, RARITIES, boosterDayKey } from "@/lib/tcg/booster-rules";
import { getBoosterState } from "@/lib/tcg/booster-service";
import { CARD_VIEW_SELECT, readCardFace, toCardView, type CardView } from "@/lib/tcg/card-view";
import { countCatalogue } from "@/lib/tcg/catalogue-counts";
import { hasDrawableCard } from "@/lib/tcg/drawable-cards";
import {
  CRAFT_FRAGMENT_COST,
  RARITIES_WITHOUT_RECYCLING,
  RECYCLE_FRAGMENTS,
  craftBlocker,
  craftCost,
  isCraftableRarity,
  isRecyclableRarity,
  spareCopies,
  type CraftBlockerCode,
  type CraftableRarity,
  type RecyclableRarity,
} from "@/lib/tcg/duplicate-rules";
import { getFragmentBalances } from "@/lib/tcg/duplicate-service";
import { SHOWCASE_CARDS_MAX } from "@/lib/tcg/profile-rules";
import { getProfileCards, type ProfileCard } from "@/lib/tcg/profile-service";
import { engagedByCard } from "@/lib/tcg/trade-engagement";
import { hasXpBoost, xpBoostFor } from "@/lib/tcg/xp-boost-rules";
import { getActiveXpBoost, type ActiveXpBoost } from "@/lib/tcg/xp-boost-service";

/**
 * Lectures des écrans « cartes » : assemblage des services existants, aucune règle nouvelle, aucune écriture (sauf `readAlbumRewards`). À appeler par
 * `src/app/cartes/reads.ts`, qui contrôle l'interrupteur puis la session : ces fonctions reçoivent un membre ACTIF déjà vérifié.
 * Une carte n'en sort que si le membre la POSSÈDE (ou, pour le profil d'un autre membre, s'il l'a mise en avant).
 */

function scoped(communityId: string) {
  return scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
}

export interface OwnedCard extends CardView {
  quantity: number;
  /** Doublons libres : exemplaires au-delà du dernier, toujours conservé, et de ceux promis dans une offre d'échange. */
  spare: number;
  /** Au moins un doublon, dans une rareté qui a un barème de recyclage. */
  recyclable: boolean;
  /** N'est plus au catalogue : gardée et affichée, mais hors décompte, non choisissable pour le profil et jamais fabriquée. */
  retired: boolean;
}

/** Cartes possédées du membre, triées par rareté puis code. Une seule requête. */
async function listOwnedCards({ userId, communityId }: SessionMember, setCodes?: string[]): Promise<OwnedCard[]> {
  const scopedDb = scoped(communityId);
  const engaged = await engagedByCard(communityId, [userId]);
  const rows = await scopedDb.cardInventory.findMany({
    where: { communityId, userId, quantity: { gt: 0 }, ...(setCodes ? { card: { setCode: { in: setCodes } } } : {}) },
    select: { quantity: true, card: { select: { ...CARD_VIEW_SELECT, active: true } } },
  });
  return rows.map(({ quantity, card }) => {
    const spare = spareCopies(quantity, engaged.get(userId)?.get(card.id));
    return { ...toCardView(card), quantity, spare, recyclable: spare > 0 && isRecyclableRarity(card.rarity), retired: !card.active };
  }).sort(compareAlbumEntries);
}

function toOwnedCount(card: OwnedCard): OwnedCount {
  return { setCode: card.setCode, rarity: card.rarity, active: !card.retired, game: card.game };
}

// ─── Boosters ───

/** Empêchement avec sa phrase affichable, ou `null` si l'action est possible maintenant. */
export interface Blocker<C extends string> {
  code: C;
  message: string;
}

export interface BoosterScreen {
  boosters: number;
  /** Au moins une carte tirable (`hasDrawableCard`) : sinon, rien ne s'achète ni ne s'ouvre. */
  cardsAvailable: boolean;
  xpBalance: number;
  price: number;
  cardsPerBooster: number;
  purchasedToday: number;
  dailyPurchaseCap: number;
  purchasesLeftToday: number;
  /** Booster gratuit du jour : `not_yet` = pas encore gagné (il s'obtient en jouant, rien à réclamer). */
  freeBoosterToday: "obtained" | "not_yet";
  /** Prochain minuit à Paris : achats et booster gratuit repartent à zéro. */
  resetsAt: Date;
  buyBlocker: Blocker<"no_cards" | "daily_cap" | "insufficient_xp"> | null;
  openBlocker: Blocker<"no_booster" | "no_cards"> | null;
  /** Chances par carte tirée, en pour mille (somme 1 000) et en pourcentage. */
  odds: { rarity: CardRarity; perMille: number; percent: number }[];
}

export async function readBoosterScreen({ userId, communityId }: SessionMember, now: Date = new Date()): Promise<BoosterScreen> {
  const scopedDb = scoped(communityId);
  const [state, freeToday, cardsAvailable] = await Promise.all([
    getBoosterState(userId, communityId, now),
    scopedDb.boosterLedger.count({ where: { communityId, userId, source: "DAILY_PLAY", sourceId: boosterDayKey(now) } }),
    hasDrawableCard(prisma),
  ]);
  const purchasesLeftToday = Math.max(0, state.dailyPurchaseCap - state.purchasedToday);
  return {
    boosters: state.boosters,
    cardsAvailable,
    xpBalance: state.xpBalance,
    price: state.price,
    cardsPerBooster: BOOSTER_SIZE,
    purchasedToday: state.purchasedToday,
    dailyPurchaseCap: state.dailyPurchaseCap,
    purchasesLeftToday,
    freeBoosterToday: freeToday > 0 ? "obtained" : "not_yet",
    resetsAt: nextParisMidnight(now),
    buyBlocker:
      !cardsAvailable ? { code: "no_cards", message: `${CARDS_SOON}.` }
      : purchasesLeftToday === 0 ? { code: "daily_cap", message: "Tu as atteint la limite d'achats du jour. Reviens demain." }
      : state.xpBalance < state.price ? { code: "insufficient_xp", message: `Il te manque ${state.price - state.xpBalance} XP.` }
      : null,
    openBlocker:
      state.boosters === 0 ? { code: "no_booster", message: "Tu n'as aucun booster à ouvrir." }
      : !cardsAvailable ? { code: "no_cards", message: `${CARDS_SOON} : tes boosters sont conservés.` }
      : null,
    odds: RARITIES.map((rarity) => ({ rarity, perMille: BOOSTER_RARITY_WEIGHTS[rarity], percent: (BOOSTER_RARITY_WEIGHTS[rarity] * 100) / BOOSTER_WEIGHT_TOTAL })),
  };
}

// ─── Album ───

export interface AlbumGamesScreen {
  overall: AlbumCount;
  /** Exclusives manquantes, tous jeux confondus (déjà comprises dans `overall.missing`). */
  missingExclusive: number;
  games: AlbumGame[];
  /** Au moins une carte tirable : l'album peut inviter à ouvrir un booster. */
  cardsAvailable: boolean;
}

export async function readAlbumGames(member: SessionMember): Promise<AlbumGamesScreen> {
  const { userId, communityId } = member;
  const scopedDb = scoped(communityId);
  const [catalogue, cardsAvailable, owned] = await Promise.all([
    countCatalogue(prisma, member),
    hasDrawableCard(prisma),
    scopedDb.cardInventory.findMany({
      where: { communityId, userId, quantity: { gt: 0 } },
      select: { card: { select: { setCode: true, rarity: true, active: true, metadata: true } } },
    }),
  ]);
  const games = buildAlbumGames(catalogue, owned.map(({ card }) => ({ setCode: card.setCode, rarity: card.rarity, active: card.active, game: readCardFace(card.metadata).game })));
  return { overall: sumAlbumGames(games), missingExclusive: sumMissingExclusive(games), games, cardsAvailable };
}

export interface AlbumGameScreen {
  /** `null` : jeu inconnu, ou pas encore ouvert (même réponse, pour ne pas annoncer un jeu à venir). */
  game: AlbumGame | null;
  /** Cartes POSSÉDÉES seulement. */
  cards: OwnedCard[];
  /** Au moins une carte tirable DE CE JEU. */
  cardsAvailable: boolean;
}

export async function readAlbumGame(member: SessionMember, key: string): Promise<AlbumGameScreen> {
  const setCodes = setCodesOfGame(key);
  const [catalogue, cards, cardsAvailable] = await Promise.all([
    countCatalogue(prisma, member, setCodes), listOwnedCards(member, setCodes), hasDrawableCard(prisma, setCodes),
  ]);
  const [game] = buildAlbumGames(catalogue, cards.map(toOwnedCount));
  return { game: game ?? null, cards, cardsAvailable };
}

export interface AlbumRewardBadge {
  id: string;
  name: string;
  icon: string;
  description: string;
  rarity: BadgeRarity;
  /** `null` = pas encore obtenu. */
  obtainedAt: Date | null;
}

export interface AlbumRewardCosmetic {
  /** Clé de `PROFILE_COSMETICS`, à équiper depuis la personnalisation du profil. */
  id: string;
  kind: ProfileCosmeticKind;
  name: string;
  description: string;
  obtainedAt: Date | null;
}

export interface AlbumRewardsScreen {
  /** Jeux complétés un jour, du plus ancien au plus récent. `missing` > 0 : des cartes ont été ajoutées depuis, rien n'est retiré. */
  completedGames: { key: string; name: string; completedAt: Date; missing: number }[];
  badges: AlbumRewardBadge[];
  /** Titre et aura. */
  cosmetics: AlbumRewardCosmetic[];
}

export async function readAlbumRewards(member: SessionMember): Promise<AlbumRewardsScreen> {
  const { userId, communityId } = member;
  await trySyncAlbumRewards("album-read", userId, communityId);
  const scopedDb = scoped(communityId);
  const now = new Date();
  const [{ games }, entitlements, badges, unlocked] = await Promise.all([
    readAlbumGames(member),
    scopedDb.profileEntitlement.findMany({ where: { communityId, userId, source: "EARNED" }, select: { key: true, startsAt: true, expiresAt: true, revokedAt: true } }),
    scopedDb.badge.findMany({ where: ALBUM_BADGE_WHERE, orderBy: { createdAt: "asc" }, select: { id: true, name: true, icon: true, description: true, rarity: true, active: true } }),
    scopedDb.userBadge.findMany({ where: { communityId, userId, badge: ALBUM_BADGE_WHERE }, select: { badgeId: true, unlockedAt: true } }),
  ]);
  const since = new Map(entitlements.filter((row) => isEntitlementActive(row, now)).map((row) => [row.key, row.startsAt]));
  const unlockedAt = new Map(unlocked.map((row) => [row.badgeId, row.unlockedAt]));
  return {
    completedGames: games.flatMap(({ key, name, completion }) => {
      const completedAt = since.get(albumMarkerKey(key));
      return completedAt ? [{ key, name, completedAt, missing: completion.missing }] : [];
    }).sort((a, b) => a.completedAt.getTime() - b.completedAt.getTime()),
    badges: badges.flatMap(({ active, ...badge }) => {
      const obtainedAt = unlockedAt.get(badge.id) ?? null;
      return active || obtainedAt ? [{ ...badge, obtainedAt }] : [];
    }),
    cosmetics: PROFILE_COSMETICS.filter(isAlbumReward).map(({ id, kind, name, description }) => ({ id, kind, name, description, obtainedAt: since.get(id) ?? null })),
  };
}

// ─── Recyclage et fabrication ───

export interface FragmentScale {
  rarity: RecyclableRarity;
  fragments: number;
  /** Fragments gagnés par doublon recyclé. */
  recycleGain: number;
  /** Coût d'une fabrication ; `null` = rareté non fabricable. */
  craftCost: number | null;
}

export interface CraftOption {
  rarity: CraftableRarity;
  /** Cartes manquantes qu'une fabrication peut donner (jamais une exclusive). */
  missing: number;
  cost: number;
  /** Fragments possédés dans cette rareté. */
  fragments: number;
  /** `null` = fabrication possible maintenant. */
  blocker: Blocker<CraftBlockerCode> | null;
}

export interface CraftGame {
  /** À passer à `craftCardAction`. */
  key: string;
  name: string;
  missingExclusive: number;
  /** Raretés fabricables présentes au catalogue du jeu. */
  rarities: CraftOption[];
}

export interface WorkshopScreen {
  scales: FragmentScale[];
  /** Raretés sans barème : ni recyclables, ni fabricables. */
  raritiesWithoutScale: readonly CardRarity[];
  recyclable: (OwnedCard & { fragmentsPerCopy: number })[];
  /** Fabrication au hasard, par jeu puis par rareté : des nombres seulement. */
  craft: CraftGame[];
  /** Cartes du catalogue non possédées, exclusives comprises (`exclusive` = combien le sont) : des nombres seulement. */
  missing: { total: number; exclusive: number; byRarity: Pick<AlbumRarityCount, "rarity" | "missing">[] };
}

export async function readWorkshop(member: SessionMember): Promise<WorkshopScreen> {
  const [owned, fragments, catalogue] = await Promise.all([
    listOwnedCards(member),
    getFragmentBalances(member.userId, member.communityId),
    countCatalogue(prisma, member),
  ]);
  const games = buildAlbumGames(catalogue, owned.map(toOwnedCount));
  const missingByRarity = new Map<CardRarity, number>();
  for (const game of games) for (const row of game.byRarity) missingByRarity.set(row.rarity, (missingByRarity.get(row.rarity) ?? 0) + row.missing);
  const craftable = new Map<string, number>();
  for (const row of catalogue) {
    const key = craftKey(albumGameKey(row.setCode), row.rarity);
    craftable.set(key, (craftable.get(key) ?? 0) + row.missingRegular);
  }
  return {
    scales: ALBUM_RARITY_ORDER.filter(isRecyclableRarity).map((rarity) => ({
      rarity, fragments: fragments[rarity], recycleGain: RECYCLE_FRAGMENTS[rarity] ?? 0, craftCost: CRAFT_FRAGMENT_COST[rarity] ?? null,
    })),
    raritiesWithoutScale: RARITIES_WITHOUT_RECYCLING,
    recyclable: owned.filter((card) => card.recyclable).map((card) => ({ ...card, fragmentsPerCopy: RECYCLE_FRAGMENTS[card.rarity] ?? 0 })),
    craft: games.map(({ key, name, missingExclusive, byRarity }) => ({
      key, name, missingExclusive,
      rarities: byRarity.map((row) => row.rarity).filter(isCraftableRarity).map((rarity) => {
        const missing = craftable.get(craftKey(key, rarity)) ?? 0;
        return { rarity, missing, cost: craftCost(rarity), fragments: fragments[rarity], blocker: craftBlocker({ rarity, missing, missingExclusive, fragments: fragments[rarity] }) };
      }),
    })).filter((game) => game.rarities.length > 0),
    missing: {
      total: sumAlbumGames(games).missing,
      exclusive: sumMissingExclusive(games),
      byRarity: ALBUM_RARITY_ORDER.flatMap((rarity) => {
        const missing = missingByRarity.get(rarity);
        return missing === undefined ? [] : [{ rarity, missing }];
      }),
    },
  };
}

function craftKey(gameKey: string, rarity: CardRarity): string {
  return `${rarity}:${gameKey}`;
}

// ─── Avatar et vitrine ───

export interface ProfileCardsView {
  /** `null` = avatar Discord. */
  avatar: CardView | null;
  showcase: CardView[];
}

function profileCardView({ cardId, ...card }: ProfileCard): CardView {
  return toCardView({ id: cardId, ...card });
}

/** Cartes mises en avant par un membre ; `null` si ce membre n'est pas actif dans la communauté du lecteur. */
export async function readProfileCards(viewer: SessionMember, targetUserId: string): Promise<ProfileCardsView | null> {
  const cards = await getProfileCards(viewer.userId, targetUserId, viewer.communityId);
  if (cards.state !== "ok") return null;
  return { avatar: cards.avatar ? profileCardView(cards.avatar) : null, showcase: cards.showcase.map(profileCardView) };
}

export interface ProfileCardsScreen extends ProfileCardsView {
  showcaseMax: number;
  /** Cartes que le membre peut choisir : possédées et encore au catalogue. */
  eligible: OwnedCard[];
}

export async function readMyProfileCards(member: SessionMember): Promise<ProfileCardsScreen | null> {
  const [chosen, owned] = await Promise.all([readProfileCards(member, member.userId), listOwnedCards(member)]);
  return chosen && { ...chosen, showcaseMax: SHOWCASE_CARDS_MAX, eligible: owned.filter((card) => !card.retired) };
}

// ─── Boost d'XP ───

export interface XpBoostScreen {
  active: ActiveXpBoost | null;
  dailyCap: number;
  usedToday: number;
  remainingToday: number;
  /** Prochain minuit à Paris : le compteur du jour repart à zéro. */
  resetsAt: Date;
  scale: { rarity: CardRarity; percent: number; durationMs: number }[];
  /** Doublons utilisables, avec le boost obtenu. */
  usable: (OwnedCard & { percent: number; durationMs: number })[];
  blocker: Blocker<"boost_active" | "daily_cap" | "no_duplicate"> | null;
}

export async function readXpBoostScreen(member: SessionMember, now: Date = new Date()): Promise<XpBoostScreen> {
  const { userId, communityId } = member;
  const scopedDb = scoped(communityId);
  const [active, usedToday, owned] = await Promise.all([
    getActiveXpBoost(userId, communityId, now),
    scopedDb.cardXpBoost.count({ where: { communityId, userId, dayKey: boosterDayKey(now) } }),
    listOwnedCards(member),
  ]);
  const usable = owned.flatMap((card) => (card.spare > 0 && !card.exclusive && hasXpBoost(card.rarity) ? [{ ...card, ...xpBoostFor(card.rarity) }] : []));
  const remainingToday = Math.max(0, XP_BOOST_DAILY_CAP - usedToday);
  return {
    active,
    dailyCap: XP_BOOST_DAILY_CAP,
    usedToday,
    remainingToday,
    resetsAt: nextParisMidnight(now),
    scale: ALBUM_RARITY_ORDER.filter(hasXpBoost).map((rarity) => ({ rarity, ...XP_BOOST_BY_RARITY[rarity] })),
    usable,
    blocker:
      active ? { code: "boost_active", message: "Un boost d'XP est déjà actif : attends sa fin pour en activer un autre." }
      : remainingToday === 0 ? { code: "daily_cap", message: "Tu as utilisé tous tes boosts d'XP du jour. Reviens demain." }
      : usable.length === 0 ? { code: "no_duplicate", message: "Tu n'as aucun doublon utilisable pour un boost d'XP." }
      : null,
  };
}
