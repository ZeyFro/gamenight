import { randomInt } from "node:crypto";
import { cache } from "react";
import type { MissionScope, MissionStatus, Prisma } from "@prisma/client";
import { communityMemberUserWhere } from "@/lib/community-isolation";
import { isMiniGamesEnabled } from "@/lib/mini-games/config";
import { QUIZ_QUESTIONS_PER_DAY } from "@/lib/mini-games/rules";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { lockCommunityProgress } from "@/lib/member-stats";
import { sharesSteamActivity } from "@/lib/steam-privacy";
import { isSteamPlayXpEnabled } from "@/lib/steam-play-xp-rules";
import { isDiscordVoicePartyEnabled } from "@/lib/discord-play-rules";
import { isCardTradesActive, isTcgEnabled } from "@/lib/tcg/config";
import type { Rng } from "@/lib/tcg/booster-rules";
import { countCatalogue } from "@/lib/tcg/catalogue-counts";
import { hasDrawableCard } from "@/lib/tcg/drawable-cards";
import { EMPTY_MISSION_CONTEXT, getMissionType, missionLabel, type MissionContext, type MissionScopeName } from "./catalog";
import { isMissionsEnabled } from "./config";
import { deriveTcgFacts } from "./context-rules";
import { drawMissions } from "./generation-rules";
import { creditBoosterInTx } from "@/lib/tcg/booster-service";
import { plural } from "@/lib/plural";
import { dailyChestSourceId, dailyChestView, weeklyChestSourceId, weeklyChestView, weeklyTierRules, type ChestView, type WeeklyChestView, type WeeklyTier } from "./chest-rules";
import { allMissionsCompleted, missionPercent, missionPeriodKey } from "./rules";
import { isReadOnlyMode } from "@/lib/read-only";

/**
 * Génération PARESSEUSE des missions (R08, PR 2/4) : appelée à la lecture, jamais par un cron. Sans variable d'environnement :
 * `tcgUsable` est fourni par l'appelant (PR4 le branchera sur le flag).
 *
 * - Idempotente : tout est tiré sous verrou consultatif (communauté, membre) ; si la période a déjà des missions pour une portée,
 *   on n'y touche plus (pas de reroll, pas de régénération d'une mission terminée, résultat stable même si le contexte change
 *   dans la journée). La clé unique + `skipDuplicates` est la seconde ceinture.
 * - AUCUNE punition : à la fin d'une période, les missions non terminées restent telles quelles (ni statut d'échec, ni série) ;
 *   la nouvelle période en génère simplement de nouvelles. Rien n'est supprimé, aucun solde n'est touché.
 * - Peu de types éligibles : on accepte MOINS de 3 missions (voir `generation-rules.ts`), aucun nouveau signal n'est inventé.
 * - Membre sans Membership ACTIVE (communauté ACTIVE) : refus `{ ok: false }` sans écriture.
 */

const TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };
const NOT_MEMBER = "Tu dois être membre actif de la communauté pour avoir des missions.";
const MISSIONS_NOT_OPEN = "Les missions ne sont pas encore ouvertes.";
const CHEST_NOT_OPEN = "Le jeu de cartes n'est pas encore ouvert : le coffre ne peut pas être ouvert pour l'instant.";
const CHEST_LOCKED = "Termine toutes tes missions du jour pour ouvrir le coffre.";
const CHEST_ALREADY = "Le coffre du jour est déjà ouvert. Reviens demain !";
const WEEKLY_NONE = "Tu n'as pas de mission cette semaine : pas de coffre hebdomadaire.";
const WEEKLY_ALREADY = "Les coffres de la semaine que tu as atteints sont déjà ouverts.";
const WEEKLY_TIERS: readonly WeeklyTier[] = [1, 2];
const SCOPES: readonly MissionScopeName[] = ["DAILY", "WEEKLY"];

/** Générateur par défaut : source cryptographique (jamais `Math.random`). Les tests injectent le leur. */
export const secureMissionRng: Rng = () => randomInt(0, 2 ** 32) / 2 ** 32;

export interface EnsureMissionsOptions {
  /** Le TCG est utilisable (évalué par l'appelant ; ce module ne lit aucune variable d'environnement). */
  tcgUsable: boolean;
  rng?: Rng;
}

export type MissionResult<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface MissionView {
  id: string;
  slot: number;
  missionType: string;
  label: string;
  target: number;
  progress: number;
  percent: number;
  status: MissionStatus;
  completedAt: Date | null;
}

export interface CurrentMissions {
  daily: MissionView[];
  weekly: MissionView[];
  dailyPeriodKey: string;
  weeklyPeriodKey: string;
  /** État du coffre du jour (lecture seule, aucun effet de bord). */
  dailyChest: ChestView;
  /** État des paliers du coffre hebdomadaire (lecture seule, aucun effet de bord). */
  weeklyChest: WeeklyChestView;
}

function scoped(tx: Prisma.TransactionClient, communityId: string) {
  return scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
}

/**
 * Faits d'éligibilité du joueur AU MOMENT du tirage (jamais relus ensuite : les missions déjà tirées ne bougent plus).
 * Requêtes groupées, sans N+1 : doublons, fragments, cartes manquantes comptées par Postgres (un seul exemplaire suffit
 * à ne plus manquer), amitiés (seulement s'il y a un doublon échangeable). Hors TCG utilisable, aucune requête TCG.
 * Wishlist (avec ou sans TCG) : mêmes critères que les boutons de vote de la page `/wishlist` (jeu de la communauté, pas encore
 * acheté), moins les jeux où le joueur a déjà voté.
 */
async function missionContext(userId: string, communityId: string, tcgUsable: boolean, now: Date): Promise<MissionContext | null> {
  const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
  const [user, unvotedWishlistGames, libraryGames, quizAnswers] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { steamId64: true, steamPlayXpEnabled: true, discordPlayEnabled: true } }),
    scopedDb.gameWishlist.count({ where: { communityId, purchasedById: null, votes: { none: { userId } } } }),
    communityMemberUserWhere(communityId).then(member => prisma.game.count({ where: { userGames: { some: { owned: true, user: member } } } })),
    isMiniGamesEnabled() ? scopedDb.gameQuizAnswer.count({ where: { communityId, userId, dayKey: missionPeriodKey("DAILY", now) } }) : QUIZ_QUESTIONS_PER_DAY,
  ]);
  if (!user) return null;
  const ctx: MissionContext = {
    ...EMPTY_MISSION_CONTEXT, steamShared: isSteamPlayXpEnabled() && sharesSteamActivity(user), discordParty: isDiscordVoicePartyEnabled() && user.discordPlayEnabled, tcgUsable, unvotedWishlistGames, libraryGames,
    quizOpen: quizAnswers < QUIZ_QUESTIONS_PER_DAY,
  };
  if (!tcgUsable) return ctx;
  const [inventory, balances, catalogue, cardsAvailable] = await Promise.all([
    scopedDb.cardInventory.findMany({ where: { communityId, userId, quantity: { gt: 1 } }, select: { quantity: true, card: { select: { rarity: true, metadata: true } } } }),
    scopedDb.fragmentBalance.findMany({ where: { communityId, userId, amount: { gt: 0 } }, select: { rarity: true, amount: true } }),
    countCatalogue(prisma, { userId, communityId }),
    hasDrawableCard(prisma),
  ]);
  const fragments: Partial<Record<(typeof balances)[number]["rarity"], number>> = {};
  for (const row of balances) fragments[row.rarity] = row.amount;
  const facts = deriveTcgFacts(inventory.map(r => ({ rarity: r.card.rarity, quantity: r.quantity, metadata: r.card.metadata })), fragments, catalogue);
  let hasFriend = false;
  if (facts.hasTradableSpare && isCardTradesActive()) {
    const friendships = await prisma.friendship.findMany({
      where: { status: "ACCEPTED", OR: [{ requesterId: userId }, { addresseeId: userId }] },
      select: { requesterId: true, addresseeId: true },
    });
    const friendIds = friendships.map(f => (f.requesterId === userId ? f.addresseeId : f.requesterId));
    if (friendIds.length > 0) {
      hasFriend = (await prisma.membership.count({ where: { communityId, userId: { in: friendIds }, status: "ACTIVE" } })) > 0;
    }
  }
  return { ...ctx, cardsAvailable, recyclableCopies: facts.recyclableCopies, canCraft: facts.canCraft, canTrade: hasFriend && facts.hasTradableSpare };
}

/**
 * Missions qui comptent maintenant, à l'écran comme pour les coffres. Une mission tirée devenue impossible (« Ouvrir un booster » sans
 * aucune carte tirable, « Réaliser 1 échange » échanges fermés) est mise de côté, jamais effacée ni remplacée, et revient quand
 * c'est de nouveau possible. Terminée, elle compte toujours.
 */
async function playableMissions<T extends { missionType: string; status: MissionStatus }>(db: Pick<Prisma.TransactionClient, "$queryRaw">, missions: T[]): Promise<T[]> {
  const tradesOpen = isCardTradesActive();
  const quizClosed = !isMiniGamesEnabled();
  const open = missions.filter((mission) => mission.status === "COMPLETED"
    || !((!tradesOpen && mission.missionType === "CARD_TRADED") || (quizClosed && mission.missionType === "QUIZ_FINISHED")));
  const blocked = (mission: T) => mission.missionType === "BOOSTER_OPENED" && mission.status !== "COMPLETED";
  return !open.some(blocked) || (await hasDrawableCard(db)) ? open : open.filter((mission) => !blocked(mission));
}

/** Crée, si elles n'existent pas encore, les missions du jour et de la semaine courants. `created` = lignes insérées par CET appel. */
export async function ensureMissionsForUser(
  userId: string, communityId: string, now: Date, options: EnsureMissionsOptions,
): Promise<MissionResult<{ created: number }>> {
  if (!isMissionsEnabled()) return { ok: false, error: MISSIONS_NOT_OPEN };
  const ctx = await missionContext(userId, communityId, options.tcgUsable, now);
  if (!ctx) return { ok: false, error: NOT_MEMBER };
  if (isReadOnlyMode()) return { ok: true, created: 0 }; // pause : les missions déjà tirées s'affichent, aucune nouvelle
  const rng = options.rng ?? secureMissionRng;
  return prisma.$transaction(async (tx) => {
    if (!(await lockCommunityProgress(tx, communityId, userId))) return { ok: false as const, error: NOT_MEMBER };
    // Sérialise les appels concurrents du même membre : le tirage et l'insertion forment un tout (pas de doublon de type).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`missions:${communityId}:${userId}`}, 0))`;
    const scopedDb = scoped(tx, communityId);
    let created = 0;
    for (const scope of SCOPES) {
      const periodKey = missionPeriodKey(scope, now);
      const existing = await scopedDb.missionAssignment.count({ where: { communityId, userId, scope, periodKey } });
      if (existing > 0) continue;
      const drawn = drawMissions(scope, ctx, rng);
      if (drawn.length === 0) continue;
      const res = await scopedDb.missionAssignment.createMany({
        data: drawn.map(d => ({ communityId, userId, scope: scope as MissionScope, periodKey, slot: d.slot, missionType: d.missionType, target: d.target })),
        skipDuplicates: true,
      });
      created += res.count;
    }
    return { ok: true as const, created };
  }, TX_OPTIONS);
}

function toView(row: {
  id: string; slot: number; missionType: string; target: number; progress: number; status: MissionStatus; completedAt: Date | null;
}): MissionView {
  const def = getMissionType(row.missionType);
  return {
    id: row.id,
    slot: row.slot,
    missionType: row.missionType,
    label: def ? missionLabel(def, row.target) : row.missionType,
    target: row.target,
    progress: row.progress,
    percent: missionPercent(row.progress, row.target),
    status: row.status,
    completedAt: row.completedAt,
  };
}

/** Missions de la période COURANTE (après `ensureMissionsForUser`), séparées par portée. Les périodes passées ne sont pas renvoyées. */
export async function getCurrentMissions(
  userId: string, communityId: string, now: Date, options: EnsureMissionsOptions,
): Promise<MissionResult<CurrentMissions>> {
  if (!isMissionsEnabled()) return { ok: false, error: MISSIONS_NOT_OPEN }; // éteint : « désactivé », rien n'est généré ni lu
  const ensured = await ensureMissionsForUser(userId, communityId, now, options);
  if (!ensured.ok) return ensured;
  return { ok: true, ...(await readMissions(userId, communityId, now, options)) };
}

/**
 * Coffre du jour ou palier de la semaine à ouvrir MAINTENANT. Lecture seule, pour le cadre affiché sur toutes les pages : rien n'est
 * tiré (une période encore sans mission n'a pas de coffre). Aucune lecture si les missions ou le jeu de cartes sont éteints.
 */
export async function hasMissionChestReady(userId: string, communityId: string, now: Date): Promise<boolean> {
  if (!isMissionsEnabled() || !isTcgEnabled()) return false;
  return chestReady(await readMissionsOnce(userId, communityId, missionPeriodKey("DAILY", now), missionPeriodKey("WEEKLY", now), true));
}

const chestReady = ({ dailyChest, weeklyChest }: CurrentMissions) =>
  dailyChest.state === "CLAIMABLE" || weeklyChest.tiers.some(tier => tier.state === "CLAIMABLE");

export interface MissionSummary {
  /** Missions du jour terminées, sur celles DÉJÀ tirées : `total` vaut 0 tant que le membre n'a pas ouvert ses missions. */
  done: number;
  total: number;
  /** Première mission du jour à terminer ; `null` s'il n'en reste pas. */
  next: string | null;
  chestReady: boolean;
}

/** Résumé pour l'accueil. Lecture seule comme `hasMissionChestReady` : rien n'est tiré. `null` si les missions sont éteintes. */
export async function getMissionSummary(userId: string, communityId: string, now: Date): Promise<MissionSummary | null> {
  if (!isMissionsEnabled()) return null;
  const current = await readMissionsOnce(userId, communityId, missionPeriodKey("DAILY", now), missionPeriodKey("WEEKLY", now), isTcgEnabled());
  const left = current.daily.filter(mission => mission.status !== "COMPLETED");
  return { done: current.daily.length - left.length, total: current.daily.length, next: left[0]?.label ?? null, chestReady: chestReady(current) };
}

function readMissions(userId: string, communityId: string, now: Date, options: { tcgUsable: boolean }): Promise<CurrentMissions> {
  return readMissionPeriods(userId, communityId, missionPeriodKey("DAILY", now), missionPeriodKey("WEEKLY", now), options.tcgUsable);
}

/**
 * Une seule lecture par rendu pour le cadre et l'accueil. Jamais pour `getCurrentMissions` : sur `/missions`, le cadre peut avoir lu
 * AVANT le tirage, et la page afficherait une période vide.
 */
const readMissionsOnce = cache(readMissionPeriods);

async function readMissionPeriods(userId: string, communityId: string, dailyPeriodKey: string, weeklyPeriodKey: string, tcgUsable: boolean): Promise<CurrentMissions> {
  const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
  const assigned = await scopedDb.missionAssignment.findMany({
    where: { communityId, userId, OR: [{ scope: "DAILY", periodKey: dailyPeriodKey }, { scope: "WEEKLY", periodKey: weeklyPeriodKey }] },
    orderBy: [{ scope: "asc" }, { slot: "asc" }],
  });
  // Jeu de cartes éteint : affichage inchangé, aucun coffre n'est ouvrable.
  const rows = tcgUsable ? await playableMissions(prisma, assigned) : assigned;
  const daily = rows.filter(r => r.scope === "DAILY");
  const claimed = (await scopedDb.boosterLedger.count({
    where: { communityId, userId, source: "MISSION_CHEST", sourceId: dailyChestSourceId(dailyPeriodKey) },
  })) > 0;
  const weekly = rows.filter(r => r.scope === "WEEKLY");
  const weeklyClaimed = await scopedDb.boosterLedger.findMany({
    where: { communityId, userId, source: "MISSION_CHEST", sourceId: { in: WEEKLY_TIERS.map(t => weeklyChestSourceId(weeklyPeriodKey, t)) } },
    select: { sourceId: true },
  });
  const claimedTiers = WEEKLY_TIERS.filter(t => weeklyClaimed.some(r => r.sourceId === weeklyChestSourceId(weeklyPeriodKey, t)));
  return {
    daily: daily.map(toView),
    weekly: weekly.map(toView),
    dailyPeriodKey,
    weeklyPeriodKey,
    dailyChest: dailyChestView({ missions: daily, claimed, tcgUsable }),
    weeklyChest: weeklyChestView({ missions: weekly, claimedTiers, tcgUsable }),
  };
}

/**
 * Ouvre le coffre du JOUR PARIS de `now` : +1 booster (T04), une seule fois. Refus en français, sans rien écrire, si le membre
 * n'est pas actif, si le TCG n'est pas utilisable (la mission reste terminée, PR4 branchera le flag), s'il n'y a aucune mission du
 * jour ou si l'une n'est pas terminée. Ne génère aucune mission. Un coffre d'un jour passé n'est plus ouvrable (perdu sans
 * conséquence). Idempotent et sûr en concurrence : verrous (membre, puis missions) + clé unique du registre.
 */
export async function claimDailyChest(
  userId: string, communityId: string, now: Date, options: { tcgUsable: boolean },
): Promise<MissionResult<{ boosters: number }>> {
  if (!isMissionsEnabled()) return { ok: false, error: MISSIONS_NOT_OPEN };
  if (!options.tcgUsable || !isTcgEnabled()) return { ok: false, error: CHEST_NOT_OPEN };
  const dayKey = missionPeriodKey("DAILY", now);
  return prisma.$transaction(async (tx) => {
    if (!(await lockCommunityProgress(tx, communityId, userId))) return { ok: false as const, error: NOT_MEMBER };
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`missions:${communityId}:${userId}`}, 0))`;
    const scopedDb = scoped(tx, communityId);
    const missions = await playableMissions(tx, await scopedDb.missionAssignment.findMany({ where: { communityId, userId, scope: "DAILY", periodKey: dayKey } }));
    if (!allMissionsCompleted(missions)) return { ok: false as const, error: CHEST_LOCKED };
    const credited = await creditBoosterInTx(tx, communityId, userId, "MISSION_CHEST", dailyChestSourceId(dayKey), now);
    if (!credited) return { ok: false as const, error: CHEST_ALREADY };
    const balance = await scopedDb.boosterBalance.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } });
    return { ok: true as const, boosters: balance.count };
  }, TX_OPTIONS);
}

/**
 * Ouvre le coffre HEBDOMADAIRE de la semaine ISO Paris de `now` : +1 booster (T04) par palier atteint non encore ouvert, tous
 * crédités dans UNE transaction (palier 1 puis palier 2 ; voir `weeklyTierRules`). Rejeu = aucun double crédit ; appels concurrents =
 * un seul crédit par palier (verrous membre + missions, clé unique du registre). Refus en français, sans écriture, si les
 * interrupteurs sont éteints, si le TCG n'est pas utilisable, si le membre n'est pas actif, s'il n'y a aucune mission de la
 * semaine, si aucun palier n'est atteint ou s'ils sont tous déjà ouverts. Ne génère aucune mission. Un coffre d'une semaine
 * passée n'est plus ouvrable (perdu sans conséquence). `credited` = boosters crédités par CET appel, `boosters` = stock après.
 */
export async function claimWeeklyChest(
  userId: string, communityId: string, now: Date, options: { tcgUsable: boolean },
): Promise<MissionResult<{ boosters: number; credited: number }>> {
  if (!isMissionsEnabled()) return { ok: false, error: MISSIONS_NOT_OPEN };
  if (!options.tcgUsable || !isTcgEnabled()) return { ok: false, error: CHEST_NOT_OPEN };
  const weekKey = missionPeriodKey("WEEKLY", now);
  return prisma.$transaction(async (tx) => {
    if (!(await lockCommunityProgress(tx, communityId, userId))) return { ok: false as const, error: NOT_MEMBER };
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`missions:${communityId}:${userId}`}, 0))`;
    const scopedDb = scoped(tx, communityId);
    const missions = await playableMissions(tx, await scopedDb.missionAssignment.findMany({ where: { communityId, userId, scope: "WEEKLY", periodKey: weekKey } }));
    const rules = weeklyTierRules(missions.length);
    if (rules.length === 0) return { ok: false as const, error: WEEKLY_NONE };
    const completed = missions.filter(m => m.status === "COMPLETED").length;
    const reached = rules.filter(r => completed >= r.required);
    if (reached.length === 0) {
      const missing = rules[0].required - completed;
      return { ok: false as const, error: `Encore ${missing} ${plural(missing, "mission")} à terminer cette semaine pour ouvrir le premier coffre.` };
    }
    let credited = 0;
    for (const rule of reached) {
      if (await creditBoosterInTx(tx, communityId, userId, "MISSION_CHEST", weeklyChestSourceId(weekKey, rule.tier), now)) credited += 1;
    }
    if (credited === 0) return { ok: false as const, error: WEEKLY_ALREADY };
    const balance = await scopedDb.boosterBalance.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } });
    return { ok: true as const, boosters: balance.count, credited };
  }, TX_OPTIONS);
}
