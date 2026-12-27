import "server-only";
import { sharesSteamActivity } from "@/lib/steam-privacy";
import { createHash, randomInt, randomUUID } from "node:crypto";
import { Prisma, type TowerChallengeMeasureKind } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { towerTransactionBudget, setTowerStatementDeadline } from "@/lib/tower-deadline";
import { logger } from "@/lib/logger";
import { isReadOnlyMode } from "@/lib/read-only";
import { recordSensitiveOperation } from "@/lib/sensitive-operation-log";
import { towerRejectionAnnouncementJoin } from "@/lib/tower-rejection-notice";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { canClaimSoloChallenge, canSubmitChallengeProof, canReceiveChallengeReward, canReceiveTeamReward, getTowerParisDayKey, isTowerTeamDailyDue } from "@/lib/tower-challenge-rules";
import { canResubmitAfterNoQuorum, challengeVoteDeadline, evaluateChallengeVote, isEarlyVoteCloseEnabled, TOWER_CHALLENGE_VOTE_QUORUM } from "@/lib/tower-challenge-voting";
import { enqueueTowerChallengeEvent, enqueueTowerDrawAnnouncement, refreshTowerProofMessage, requeueTowerRejectionNotices } from "@/lib/tower-challenge-announcements";
import { parseTowerProofImages, TOWER_PROOF_IMAGE_MAX_COUNT, TOWER_PROOF_TEXT_MAX_LENGTH, TOWER_SITE_PROOF_MARKER, type TowerProofImage } from "@/lib/tower-proof-images-shared";
import { isTowerDiscordVotesEnabled, towerVoterEligibility } from "@/lib/tower-vote-eligibility";
import { TOWER_SOLO_IMPORT_PACK, TOWER_TEAM_IMPORT_PACK, towerChallengeDefinitionContentSchema, towerImportDefinitionData } from "@/lib/tower-challenge-import-packs";
import { getTowerSchoolSeason } from "@/lib/tower-challenge-seasons";
import { filterChallengesPlayable, isGamePlatformsEnabled, isPlayableByGroup, isPlayableOnPlayerPlatforms, loadGamePlatforms } from "@/lib/game-platforms";
import { createTowerChallengeProofCode, towerProofSatisfiesCodeRule } from "@/lib/tower-challenge-proof-rules";
import { isCoherentMeasure, isTowerSteamAutovalidateEnabled, towerChallengeMeasureSchema } from "@/lib/tower-steam-measure-rules";
import { getPendingProofAgingAction } from "@/lib/tower-challenge-aging-rules";
import { canReviewTowerChallengeAppeal, isTowerChallengeAppealWindowOpen, TOWER_CHALLENGE_APPEAL_WINDOW_MS } from "@/lib/tower-challenge-appeal-rules";
import { buildTowerChallengeTitle, buildTowerGenreChallengeTitle, buildTowerUnPeuDeToutTitle } from "@/lib/tower-challenge-title";
import { selectTeamChallengeDefinition, TOWER_TEAM_CHALLENGE_MIN_OWNERS } from "@/lib/tower-team-game-selection";
import {
  allGenreCandidates, candidateInstructions, dedupeDrawCandidates, excludePlayedCandidates, freeGameCandidates,
  freeGameLabelsFromOfferTitles, genreCandidates, matchCatalogueLabelForGame, ownedGameCandidates,
  type TowerDrawCandidate,
} from "@/lib/tower-challenge-draw";
import { TOWER_POPULAR_GAMES_STEAM_APP_IDS } from "@/lib/tower-challenge-popular-games-catalogue";
import type { TowerChallengeGenre } from "@/lib/tower-challenge-genre-catalogue";
import { selectEligibleGenreChallenges } from "@/lib/tower-genre-challenge-selection";
import { genresFromRoleIds } from "@/lib/tower-genre-roles";
import { getGuildMemberRoles } from "@/lib/discord-rest";
import { getPlayerAchievements } from "@/lib/steam";
import { getCachedSteamAchievementCatalogue } from "@/lib/tower-steam-achievement-catalogue";
import {
  buildSteamAchievementChallengeTitle, buildSteamAchievementObjective, pickEligibleSteamAchievement, towerFloorsForAchievementRarity,
} from "@/lib/tower-steam-achievement-rules";

const id = z.string().min(1).max(191).regex(/^[a-zA-Z0-9_-]+$/);
const actorSchema = z.object({ communityId: id, userId: id });
const claimSchema = actorSchema.extend({ requestKey: z.string().regex(/^[a-zA-Z0-9_-]{16,100}$/) });
const attemptSchema = actorSchema.extend({ attemptId: id });
const teamChallengeSchema = actorSchema.extend({ teamId: id });
const confirmParticipantSchema = attemptSchema.extend({ participantId: id });
const proofSchema = attemptSchema.extend({
  proofText: z.string().trim().min(1).max(1500),
  proofChannelId: z.string().regex(/^[0-9]{16,20}$/),
  proofMessageId: z.string().regex(/^[0-9]{16,20}$/),
  publicationConsent: z.boolean(),
});
const siteProofSchema = attemptSchema.extend({
  proofText: z.string().trim().max(TOWER_PROOF_TEXT_MAX_LENGTH).optional(),
  publicationConsent: z.boolean(),
});
const voteSchema = attemptSchema.extend({ approve: z.boolean() });
const appealSchema = attemptSchema.extend({ reason: z.string().trim().min(1).max(1000) });
const appealDecisionSchema = z.object({
  communityId: id, userId: id, appealId: id,
  decision: z.enum(["UPHELD", "OVERTURNED"]), decisionReason: z.string().trim().min(1).max(1000),
});
const arbiterConfigurationSchema = actorSchema.extend({ arbiterUserId: id });
export type Actor = z.infer<typeof actorSchema>;
const now = () => new Date(Date.now());

type ChallengeMeta = {
  id: string;
  proofCode: string | null;
  rejectedAt: Date | null;
  staffReportedAt: Date | null;
  archivedAt: Date | null;
  appealStatus: string | null;
  /** §9.1 : défi qui accepte une preuve antérieure à l'attribution (code de preuve non exigé). */
  allowsPastProof: boolean;
  /** §8.5 : catégorie de variété du défi, ou null. */
  category: string | null;
};

async function loadChallengeMeta(scopedDb: Prisma.TransactionClient, communityId: string, attemptId: string): Promise<ChallengeMeta> {
  // Pause : la page se lit ; un code de preuve manquant sera créé à la première lecture après la reprise.
  const generated = isReadOnlyMode()
    ? Prisma.sql`SELECT NULL::text AS id, NULL::text AS "proofCode" WHERE false`
    : Prisma.sql`
      UPDATE "TowerChallengeAttempt" SET "proofCode" = COALESCE("proofCode", ${createTowerChallengeProofCode()})
      WHERE id = ${attemptId} AND "communityId" = ${communityId} AND status IN ('ASSIGNED', 'SUBMITTED')
        AND "proofCode" IS NULL
      RETURNING id, "proofCode"`;
  const [row] = await scopedDb.$queryRaw<ChallengeMeta[]>`
    WITH generated AS (${generated})
    SELECT a.id, COALESCE(generated."proofCode", a."proofCode") AS "proofCode",
      a."rejectedAt", a."staffReportedAt", a."archivedAt", appeal.status AS "appealStatus",
      COALESCE(definition."allowsPastProof", false) AS "allowsPastProof", definition.category AS "category"
    FROM "TowerChallengeAttempt" a
    LEFT JOIN generated ON generated.id = a.id
    LEFT JOIN "TowerChallengeDefinition" definition ON definition.id = a."definitionId" AND definition."communityId" = a."communityId"
    LEFT JOIN "TowerChallengeAppeal" appeal ON appeal."communityId" = a."communityId" AND appeal."attemptId" = a.id
    WHERE a.id = ${attemptId} AND a."communityId" = ${communityId}
  `;
  if (!row) throw new Error("Tentative Tower introuvable dans sa communauté");
  return row;
}

async function reportAndArchiveUnquorateProofs(scopedDb: Prisma.TransactionClient, communityId: string, current: Date) {
  const candidates = await scopedDb.$queryRaw<{
    id: string;
    status: string;
    submittedAt: Date;
    qualifyingVoteCount: bigint;
    staffReportedAt: Date | null;
    archivedAt: Date | null;
    hasOpenAppeal: boolean;
  }[]>`
    SELECT a.id, a.status, a."submittedAt", a."staffReportedAt", a."archivedAt",
      (SELECT COUNT(*) FROM "TowerChallengeVote" v
        WHERE v."communityId" = a."communityId" AND v."attemptId" = a.id
          AND v."userId" <> a."userId" AND v."createdAt" >= a."submittedAt"
          AND v."createdAt" < a."submittedAt" + interval '24 hours'
          AND NOT EXISTS (SELECT 1 FROM "TowerChallengeAttemptParticipant" p
            WHERE p."communityId" = a."communityId" AND p."attemptId" = a.id AND p."userId" = v."userId")) AS "qualifyingVoteCount",
      EXISTS (SELECT 1 FROM "TowerChallengeAppeal" appeal
        WHERE appeal."communityId" = a."communityId" AND appeal."attemptId" = a.id AND appeal.status = 'OPEN') AS "hasOpenAppeal"
    FROM "TowerChallengeAttempt" a
    WHERE a."communityId" = ${communityId} AND a.status = 'SUBMITTED'
      AND a."submittedAt" <= ${new Date(current.getTime() - 7 * 24 * 3600000)}
      AND a."archivedAt" IS NULL
      AND (a."staffReportedAt" IS NULL OR a."submittedAt" <= ${new Date(current.getTime() - 30 * 24 * 3600000)})
      AND NOT EXISTS (SELECT 1 FROM "TowerChallengeAppeal" appeal
        WHERE appeal."communityId" = a."communityId" AND appeal."attemptId" = a.id AND appeal.status = 'OPEN')
      AND (SELECT COUNT(*) FROM "TowerChallengeVote" v
        WHERE v."communityId" = a."communityId" AND v."attemptId" = a.id
          AND v."userId" <> a."userId" AND v."createdAt" >= a."submittedAt"
          AND v."createdAt" < a."submittedAt" + interval '24 hours'
          AND NOT EXISTS (SELECT 1 FROM "TowerChallengeAttemptParticipant" p
            WHERE p."communityId" = a."communityId" AND p."attemptId" = a.id AND p."userId" = v."userId")) < 3
    ORDER BY a."submittedAt", a.id LIMIT 25 FOR UPDATE OF a SKIP LOCKED
  `;
  let reported = 0;
  let archived = 0;
  for (const candidate of candidates) {
    const action = getPendingProofAgingAction({
      status: candidate.status,
      submittedAt: candidate.submittedAt,
      now: current,
      qualifyingVoteCount: Number(candidate.qualifyingVoteCount),
      staffReportedAt: candidate.staffReportedAt,
      archivedAt: candidate.archivedAt,
      hasOpenAppeal: candidate.hasOpenAppeal,
    });
    if (action === "REPORT_STAFF") {
      const updated = await scopedDb.$executeRaw`
        UPDATE "TowerChallengeAttempt" SET "staffReportedAt" = ${current}
        WHERE id = ${candidate.id} AND "communityId" = ${communityId}
          AND status = 'SUBMITTED' AND "staffReportedAt" IS NULL AND "archivedAt" IS NULL
      `;
      if (updated) reported++;
    } else if (action === "ARCHIVE") {
      const updated = await scopedDb.$executeRaw`
        UPDATE "TowerChallengeAttempt" SET "archivedAt" = ${current}
        WHERE id = ${candidate.id} AND "communityId" = ${communityId}
          AND status = 'SUBMITTED' AND "staffReportedAt" IS NOT NULL AND "archivedAt" IS NULL
      `;
      if (updated) archived++;
    }
  }
  return { reported, archived };
}

// Entrées internes : l'adaptateur Discord doit authentifier l'acteur et l'origine du bouton.
export async function withTower<T>(actor: Actor, work: (scopedDb: Prisma.TransactionClient, transaction: Prisma.TransactionClient) => Promise<T>, deadline?: Date) {
  if (process.env.TOWER_CHALLENGES_ENABLED !== "true") return { status: "DISABLED" } as const;
  const budget = towerTransactionBudget(deadline);
  return prisma.$transaction(async tx => {
    await setTowerStatementDeadline(tx, deadline);
    const [community] = await tx.$queryRaw<{ status: string; towerChallengesEnabled: boolean }[]>`
      SELECT status, "towerChallengesEnabled" FROM "Community"
      WHERE id = ${actor.communityId} FOR SHARE
    `;
    if (community?.status !== "ACTIVE" || !community.towerChallengesEnabled) return { status: "UNAVAILABLE" } as const;
    await setTowerStatementDeadline(tx, deadline);
    const [member] = await tx.$queryRaw<{ status: string }[]>`
      SELECT status FROM "Membership"
      WHERE "communityId" = ${actor.communityId} AND "userId" = ${actor.userId} FOR SHARE
    `;
    if (member?.status !== "ACTIVE") return { status: "UNAVAILABLE" } as const;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [actor.communityId], includesDefault: false });
    return work(scopedDb, tx);
  }, budget);
}

export async function lockProgress(scopedDb: Prisma.TransactionClient, actor: Actor) {
  await scopedDb.towerChallengeProgress.createMany({ data: [actor], skipDuplicates: true });
  await scopedDb.$queryRaw`
    SELECT "userId" FROM "TowerChallengeProgress"
    WHERE "communityId" = ${actor.communityId} AND "userId" = ${actor.userId} FOR UPDATE
  `;
  return scopedDb.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: actor } });
}

export async function rewardedTowerCompletions(scopedDb: Prisma.TransactionClient, actor: Actor, current: Date) {
  const since = new Date(current.getTime() - 48 * 3600000);
  const [solo, team] = await Promise.all([
    scopedDb.towerChallengeAttempt.findMany({
      where: { ...actor, teamId: null, rewardedAt: { gte: since, lte: current } }, select: { rewardedAt: true },
    }),
    scopedDb.towerChallengeAttemptParticipant.findMany({
      where: { ...actor, rewardedAt: { gte: since, lte: current } }, select: { rewardedAt: true },
    }),
  ]);
  return [...solo, ...team].flatMap(row => row.rewardedAt ? [row.rewardedAt] : []);
}

/** Appids Steam mesurables pour ce joueur : compte Steam lié, activité partagée (réglage de confidentialité Steam unique) et jeu possédé. */
async function towerMeasurableAppIds(transaction: Prisma.TransactionClient, scopedDb: Prisma.TransactionClient, userId: string, appIds: number[]) {
  const user = await transaction.user.findUnique({ where: { id: userId }, select: { steamId64: true, steamPlayXpEnabled: true } });
  if (!user || !sharesSteamActivity(user)) return new Set<number>();
  const ownedGames = await scopedDb.userGame.findMany({
    where: { userId, owned: true, game: { steamAppId: { in: appIds } } }, select: { game: { select: { steamAppId: true } } },
  });
  return new Set(ownedGames.flatMap(row => row.game.steamAppId === null ? [] : [row.game.steamAppId]));
}

/**
 * Génère au plus UN défi « succès Steam » (PR 1/3) pour un jeu Steam possédé par le joueur qui n'en a pas encore, avant de
 * choisir parmi les définitions candidates. Best effort : jamais bloquant (délais Steam courts, cache 24 h), toute
 * erreur est journalisée puis ignorée — l'attribution retombe alors sur le catalogue existant pour ce jeu.
 */
async function ensureSteamAchievementChallenge(scopedDb: Prisma.TransactionClient, transaction: Prisma.TransactionClient, communityId: string, userId: string) {
  if (!isTowerSteamAutovalidateEnabled() || !process.env.STEAM_API_KEY) return;
  const user = await transaction.user.findUnique({ where: { id: userId }, select: { steamId64: true, steamPlayXpEnabled: true } });
  if (!user?.steamId64 || !user.steamPlayXpEnabled) return;
  const ownedSteamGames = await scopedDb.userGame.findMany({
    where: { userId, owned: true, game: { steamAppId: { not: null } } },
    select: { gameId: true, game: { select: { steamAppId: true } } },
    take: 25,
  });
  // Un seul jeu essayé par attribution : borne les appels Steam, reste imperceptible pour `/tower défi`.
  const candidate = ownedSteamGames.find((row) => row.game.steamAppId !== null);
  if (!candidate?.game.steamAppId) return;
  const existing = await scopedDb.towerChallengeDefinition.findFirst({
    where: { communityId, mode: "SOLO", active: true, gameId: candidate.gameId, measureKind: "STEAM_ACHIEVEMENT" }, select: { id: true },
  });
  if (existing) return;
  try {
    const catalogue = await getCachedSteamAchievementCatalogue(candidate.game.steamAppId, now());
    if (!catalogue?.length) return;
    const achievements = await getPlayerAchievements(user.steamId64, candidate.game.steamAppId, { signal: AbortSignal.timeout(6000) });
    const unlocked = new Set(achievements.ok ? achievements.achievements.filter((achievement) => achievement.achieved).map((achievement) => achievement.apiname) : []);
    const picked = pickEligibleSteamAchievement(catalogue, unlocked);
    if (!picked) return;
    await scopedDb.towerChallengeDefinition.create({
      data: {
        communityId, mode: "SOLO", active: true, gameId: candidate.gameId,
        title: buildSteamAchievementChallengeTitle(picked.name),
        instructions: buildSteamAchievementObjective(picked.description),
        rewardFloors: towerFloorsForAchievementRarity(picked.percent),
        measureKind: "STEAM_ACHIEVEMENT", measureAppId: candidate.game.steamAppId, measureTarget: 1, measureAchievement: picked.apiname,
      },
    });
  } catch (error) {
    logger.warn("tower:steam-succes", "Défi succès Steam non généré, l'attribution retombe sur le catalogue existant.", {
      userId, errorType: error instanceof Error ? error.name : "inconnue",
    });
  }
}

/**
 * Défi fabriqué à la volée depuis les catalogues #845 (par jeu) ou #846 (par genre), quand aucune définition en base
 * ne couvre les jeux du joueur / de l'équipe. Le type reste compatible avec les candidats `TowerChallengeDefinition`
 * lus en base, pour que la suite de l'attribution soit identique.
 */
type CatalogueChallenge = {
  id: string;
  title: string;
  instructions: string;
  rewardFloors: number;
  gameId: string | null;
  measureKind: TowerChallengeMeasureKind | null;
  measureAppId: number | null;
  measureTarget: number | null;
  measureAchievement: string | null;
  attributedTitle: string;
};

/**
 * Rôles de genre Discord du joueur (décision Maxime, 05/12/2026). Best effort : sans jeton, sans serveur ou sur une
 * erreur Discord, on renvoie une liste vide et le repli continue sur les jeux possédés — jamais bloquant.
 */
async function towerGenreRoleIds(transaction: Prisma.TransactionClient, communityId: string, userId: string): Promise<string[]> {
  if (!process.env.DISCORD_BOT_TOKEN) return [];
  try {
    const [community, user] = await Promise.all([
      transaction.community.findUnique({ where: { id: communityId }, select: { discordGuildId: true } }),
      transaction.user.findUnique({ where: { id: userId }, select: { discordId: true } }),
    ]);
    if (!community?.discordGuildId || !user?.discordId) return [];
    const member = await getGuildMemberRoles({ guildId: community.discordGuildId, userId: user.discordId, deadline: new Date(Date.now() + 3000) });
    return member.ok ? member.data.roles : [];
  } catch (error) {
    logger.warn("tower:genre-roles", "Rôles de genre Discord indisponibles : repli sur les jeux possédés.", {
      communityId, errorType: error instanceof Error ? error.name : "inconnue",
    });
    return [];
  }
}

/** Titre affiché d'un défi de catalogue : jeu précis (nom réel de la bibliothèque quand il existe), genre, ou « Un peu de tout ». */
function catalogueAttributedTitle(candidate: TowerDrawCandidate, unPeuDeTout: boolean, gameName: string | null): string {
  if (candidate.source === "GAME") return buildTowerChallengeTitle(gameName ?? candidate.label, candidate.challenge.title);
  return unPeuDeTout
    ? buildTowerUnPeuDeToutTitle(candidate.challenge.title)
    : buildTowerGenreChallengeTitle(candidate.genreLabel, candidate.challenge.title);
}

/** `Game.id` déjà connus pour des libellés du catalogue (recherche par appid Steam, jamais par nom approximatif). */
async function knownCatalogueGameIds(
  scopedDb: Prisma.TransactionClient, labels: readonly string[],
): Promise<Record<string, string>> {
  const appIds = labels.flatMap((label) => TOWER_POPULAR_GAMES_STEAM_APP_IDS[label] ? [TOWER_POPULAR_GAMES_STEAM_APP_IDS[label]] : []);
  if (!appIds.length) return {};
  const games = await scopedDb.game.findMany({ where: { steamAppId: { in: appIds } }, select: { id: true, steamAppId: true } });
  const idByAppId = new Map(games.flatMap((game) => game.steamAppId === null ? [] : [[game.steamAppId, game.id] as const]));
  const result: Record<string, string> = {};
  for (const label of labels) {
    const appId = TOWER_POPULAR_GAMES_STEAM_APP_IDS[label];
    const id = appId === undefined ? undefined : idByAppId.get(appId);
    if (id) result[label] = id;
  }
  return result;
}

/**
 * Crée (ou réutilise) la définition Tower d'un défi de catalogue, sans import massif et sans migration. L'identifiant
 * est déterministe : deux attributions du même défi dans la même communauté réutilisent la même ligne.
 */
async function ensureCatalogueChallenge(
  scopedDb: Prisma.TransactionClient,
  input: { communityId: string; mode: "SOLO" | "TEAM"; candidate: TowerDrawCandidate; unPeuDeTout: boolean },
): Promise<CatalogueChallenge> {
  const title = input.candidate.challenge.title;
  const gameId = input.candidate.source === "GAME" ? input.candidate.gameId : null;
  const id = "towercat-" + createHash("sha1")
    .update([input.communityId, input.mode, gameId ?? "", title].join("|"))
    .digest("hex")
    .slice(0, 24);
  // Nom réel du jeu (ex. « Counter-Strike 2 » plutôt que le libellé court « CS2 ») : le titre attribué reste lisible
  // et correspond à la ligne `Game` que le joueur voit dans sa bibliothèque.
  const gameName = input.candidate.source === "GAME" && input.candidate.gameId
    ? (await scopedDb.game.findUnique({ where: { id: input.candidate.gameId }, select: { name: true } }))?.name ?? input.candidate.label
    : null;
  // Même course que sur l'attribution (#1242) : deux passages fabriquent la même ligne.
  await scopedDb.towerChallengeDefinition.createMany({
    data: [{
      id, communityId: input.communityId, mode: input.mode, title,
      instructions: candidateInstructions(input.candidate), rewardFloors: input.candidate.challenge.rewardFloors,
      gameId, active: true,
    }],
    skipDuplicates: true,
  });
  const definition = await scopedDb.towerChallengeDefinition.findUniqueOrThrow({
    where: { id },
    select: { id: true, title: true, instructions: true, rewardFloors: true, gameId: true },
  });
  return {
    ...definition, measureKind: null, measureAppId: null, measureTarget: null, measureAchievement: null,
    attributedTitle: catalogueAttributedTitle(input.candidate, input.unPeuDeTout, gameName),
  };
}

/** Choisit dans une marche du repli, en évitant les défis déjà joués tant qu'il en reste. */
function pickDrawCandidate(candidates: TowerDrawCandidate[], playedTitles: readonly string[]) {
  const deduped = dedupeDrawCandidates(candidates);
  if (!deduped.length) return null;
  const unseen = excludePlayedCandidates(deduped, playedTitles);
  const pool = unseen.length ? unseen : deduped;
  return pool[randomInt(pool.length)];
}

/**
 * Repli SOLO (C029/C079) : jeu possédé → jeu gratuit → défi de genre (jeux possédés ou rôles de genre Discord) →
 * « Un peu de tout ». Jamais un jeu payant que le joueur ne possède pas : le catalogue par jeu n'est indexé que sur
 * des jeux possédés ou gratuits. Retourne null uniquement si le filtre de plateformes exclut explicitement un jeu du
 * joueur (garde existante : jamais un défi impossible sur ses plateformes déclarées).
 */
async function drawSoloCatalogueChallenge(input: {
  scopedDb: Prisma.TransactionClient;
  transaction: Prisma.TransactionClient;
  communityId: string;
  userId: string;
  current: Date;
}): Promise<CatalogueChallenge | null> {
  const { scopedDb, transaction, communityId, userId, current } = input;
  const ownedRows = await scopedDb.userGame.findMany({
    where: { userId, owned: true },
    select: { game: { select: { id: true, name: true, steamAppId: true } } },
  });
  const ownedGames = ownedRows.map((row) => row.game);
  const [player, platformsByGameId] = await Promise.all([
    scopedDb.user.findUnique({ where: { id: userId }, select: { availablePlatforms: true } }),
    isGamePlatformsEnabled() ? loadGamePlatforms(ownedGames.map((game) => game.id)) : Promise.resolve(new Map<string, string[]>()),
  ]);
  const playerPlatforms = player?.availablePlatforms ?? [];
  const playableGames = isGamePlatformsEnabled()
    ? ownedGames.filter((game) => isPlayableOnPlayerPlatforms(platformsByGameId.get(game.id) ?? [], playerPlatforms))
    : ownedGames;
  const platformExcluded = ownedGames.length - playableGames.length;
  const played = await scopedDb.towerChallengeAttempt.findMany({
    where: { communityId, userId }, select: { definition: { select: { title: true } } },
  });
  const playedTitles = played.map((row) => row.definition.title);
  const offers = await scopedDb.freeGameOffer.findMany({
    where: { communityId, startsAt: { lte: current }, endsAt: { gt: current } }, select: { title: true },
  });
  const ownedLabels = new Set(ownedGames.flatMap((game) => {
    const label = matchCatalogueLabelForGame(game);
    return label ? [label] : [];
  }));
  const freeLabels = freeGameLabelsFromOfferTitles(offers.map((offer) => offer.title))
    .filter((label) => !ownedLabels.has(label));
  const roleGenres = genresFromRoleIds(await towerGenreRoleIds(transaction, communityId, userId));
  const genres = [...new Set([
    ...selectEligibleGenreChallenges([
      ...playableGames.map((game) => ({ name: game.name })),
      ...offers.map((offer) => ({ name: offer.title, free: true })),
    ]).map((challenge) => challenge.genre as TowerChallengeGenre),
    ...roleGenres.genres,
  ])];
  const tiers: { candidates: TowerDrawCandidate[]; unPeuDeTout: boolean }[] = [
    { candidates: ownedGameCandidates(playableGames), unPeuDeTout: false },
    { candidates: freeGameCandidates(freeLabels, await knownCatalogueGameIds(scopedDb, freeLabels)), unPeuDeTout: false },
    { candidates: genreCandidates(genres), unPeuDeTout: false },
  ];
  // Dernier repli « Un peu de tout » : jamais quand le filtre de plateformes exclut déjà un jeu du joueur (le défi
  // ne pourrait pas être garanti jouable), sauf s'il a explicitement coché le rôle « Un peu de tout ».
  if (roleGenres.allGenres || platformExcluded === 0) tiers.push({ candidates: allGenreCandidates(), unPeuDeTout: true });
  for (const tier of tiers) {
    const candidate = pickDrawCandidate(tier.candidates, playedTitles);
    if (candidate) return ensureCatalogueChallenge(scopedDb, { communityId, mode: "SOLO", candidate, unPeuDeTout: tier.unPeuDeTout });
  }
  return null;
}

export async function claimSoloTowerChallenge(input: unknown) {
  const parsed = claimSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, requestKey } = parsed.data;
  const actor = { communityId, userId };
  return withTower(actor, async (scopedDb, transaction) => {
    const progress = await lockProgress(scopedDb, actor);
    const existing = await scopedDb.towerChallengeAttempt.findUnique({
      where: { communityId_userId_requestKey: { ...actor, requestKey } }, select: { id: true },
    });
    if (existing) {
      await loadChallengeMeta(scopedDb, communityId, existing.id);
      return { status: "CLAIMED", attemptId: existing.id, replayed: true } as const;
    }
    const assignedAt = now();
    if (!canClaimSoloChallenge(progress.lastSoloClaimAt, assignedAt)) return { status: "COOLDOWN" } as const;
    await ensureSteamAchievementChallenge(scopedDb, transaction, communityId, userId);
    const owned = await scopedDb.userGame.findMany({ where: { userId, owned: true }, select: { gameId: true } });
    // Retour de Maxime (« défis super nuls ») : un défi SANS jeu associé n'est plus jamais proposé — un défi n'est
    // attribué que pour un jeu de la bibliothèque possédée du joueur (Steam ou ajout manuel, les deux comptent).
    const allCandidates = owned.length ? await scopedDb.towerChallengeDefinition.findMany({
      where: { communityId, active: true, mode: "SOLO", gameId: { in: owned.map(game => game.gameId) } },
      select: { id: true, title: true, instructions: true, rewardFloors: true, gameId: true,
        measureKind: true, measureAppId: true, measureTarget: true, measureAchievement: true },
    }) : [];
    // Un défi mesurable Steam n'est proposé qu'à un joueur dont le compte Steam est lié et qui possède le jeu mesuré,
    // jamais quand la validation automatique est éteinte : il ne peut pas être « impossible » pour lui.
    const measuredAppIds = allCandidates.flatMap(candidate => candidate.measureAppId ? [candidate.measureAppId] : []);
    const measurable = isTowerSteamAutovalidateEnabled() && measuredAppIds.length
      ? await towerMeasurableAppIds(transaction, scopedDb, userId, measuredAppIds) : new Set<number>();
    const candidates = allCandidates.filter(candidate => !candidate.measureKind || (candidate.measureAppId !== null && measurable.has(candidate.measureAppId)));
    // Aucun défi impossible sur les plateformes du joueur (GAME_PLATFORMS_ENABLED) : jamais proposé.
    const playable = isGamePlatformsEnabled()
      ? await (async () => {
          const me = await scopedDb.user.findUnique({ where: { id: userId }, select: { availablePlatforms: true } });
          const byGame = await loadGamePlatforms(candidates.flatMap(candidate => candidate.gameId ? [candidate.gameId] : []));
          return filterChallengesPlayable(candidates, byGame, gamePlatforms => isPlayableOnPlayerPlatforms(gamePlatforms, me?.availablePlatforms ?? []));
        })()
      : candidates;
    let chosen: {
      id: string; title: string; instructions: string; rewardFloors: number; gameId: string | null;
      measureKind: TowerChallengeMeasureKind | null; measureAppId: number | null; measureTarget: number | null;
      measureAchievement: string | null; attributedTitle: string;
    } | null = null;
    if (playable.length) {
      const played = await scopedDb.towerChallengeAttempt.findMany({
        where: { communityId, userId, definitionId: { in: playable.map(candidate => candidate.id) } },
        select: { definitionId: true },
        distinct: ["definitionId"],
      });
      const playedIds = new Set(played.map(attempt => attempt.definitionId));
      const unseen = playable.filter(candidate => !playedIds.has(candidate.id));
      const pool = unseen.length ? unseen : playable;
      const picked = pool[randomInt(pool.length)];
      // Format du titre (retour de Maxime) : le jeu en premier, "🎮 Lance : <jeu>" ; les défis « succès Steam » générés
      // ci-dessus ont déjà leur titre final ("Débloque le succès « … »"), jamais re-préfixés.
      const attributedTitle = picked.measureKind === "STEAM_ACHIEVEMENT" ? picked.title
        : buildTowerChallengeTitle((await transaction.game.findUnique({ where: { id: picked.gameId as string }, select: { name: true } }))?.name ?? "", picked.title);
      chosen = { ...picked, attributedTitle };
    } else {
      // Repli catalogue #845/#846 (C029/C079) : plus jamais « Aucun défi n'est disponible » pour un joueur qui a des
      // jeux ou des rôles de genre ; le jeu précis d'abord, puis gratuit, puis genre, puis « Un peu de tout ».
      chosen = await drawSoloCatalogueChallenge({ scopedDb, transaction, communityId, userId, current: assignedAt });
    }
    if (!chosen) return { status: "NO_CHALLENGE" } as const;
    const attempt = await scopedDb.towerChallengeAttempt.create({
      data: { ...actor, requestKey, definitionId: chosen.id, title: chosen.attributedTitle, instructions: chosen.instructions,
        rewardFloors: chosen.rewardFloors, assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * 3600000),
        // Instantané de la mesure : une modification du catalogue ne change pas un défi attribué.
        ...(chosen.measureKind ? { measureKind: chosen.measureKind, measureAppId: chosen.measureAppId, measureTarget: chosen.measureTarget,
          measureAchievement: chosen.measureAchievement, measureStatus: "WATCHING" } : {}) },
      select: { id: true },
    });
    await loadChallengeMeta(scopedDb, communityId, attempt.id);
    await scopedDb.towerChallengeProgress.update({ where: { communityId_userId: actor }, data: { lastSoloClaimAt: assignedAt } });
    // Message « @joueur a tiré le défi » dans ⚡・épreuves (file de notifications, jamais d'appel Discord ici) : tirage du site ET de /tower defi.
    await enqueueTowerDrawAnnouncement(scopedDb, communityId, attempt.id);
    return { status: "CLAIMED", attemptId: attempt.id, replayed: false, measured: Boolean(chosen.measureKind) } as const;
  });
}

/**
 * Repli ÉQUIPE (C029/C079) : jeu partagé par au moins deux membres → jeu gratuit → défi de genre (jeux des membres
 * ou rôles de genre Discord du joueur qui déclenche le tirage) → « Un peu de tout ». Jamais un jeu payant qu'aucun
 * membre ne possède. Une équipe sans aucun jeu déclaré garde le comportement antérieur (aucun repli).
 */
async function drawTeamCatalogueChallenge(input: {
  scopedDb: Prisma.TransactionClient;
  transaction: Prisma.TransactionClient;
  communityId: string;
  userId: string;
  teamId: string;
  memberIds: string[];
  current: Date;
}): Promise<CatalogueChallenge | null> {
  const { scopedDb, transaction, communityId, userId, teamId, memberIds, current } = input;
  const ownedRows = await scopedDb.userGame.findMany({
    where: { userId: { in: memberIds }, owned: true },
    select: { gameId: true, game: { select: { id: true, name: true, steamAppId: true } } },
  });
  if (!ownedRows.length) return null;
  const ownerCount = new Map<string, number>();
  for (const row of ownedRows) ownerCount.set(row.gameId, (ownerCount.get(row.gameId) ?? 0) + 1);
  const allGames = new Map(ownedRows.map((row) => [row.game.id, row.game]));
  const sharedGames = [...new Set(ownedRows
    .filter((row) => (ownerCount.get(row.gameId) ?? 0) >= TOWER_TEAM_CHALLENGE_MIN_OWNERS)
    .map((row) => row.game.id))]
    .flatMap((id) => { const game = allGames.get(id); return game ? [game] : []; });
  const [members, platformsByGameId] = await Promise.all([
    scopedDb.user.findMany({ where: { id: { in: memberIds } }, select: { availablePlatforms: true } }),
    isGamePlatformsEnabled() ? loadGamePlatforms([...allGames.keys()]) : Promise.resolve(new Map<string, string[]>()),
  ]);
  const memberPlatforms = members.map((member) => member.availablePlatforms);
  const playable = (game: { id: string }) => !isGamePlatformsEnabled()
    || isPlayableByGroup(platformsByGameId.get(game.id) ?? [], memberPlatforms);
  const playableShared = sharedGames.filter(playable);
  const playableAll = [...allGames.values()].filter(playable);
  const platformExcluded = allGames.size - playableAll.length;
  const played = await scopedDb.towerChallengeAttempt.findMany({
    where: { communityId, teamId }, select: { definition: { select: { title: true } } },
  });
  const playedTitles = played.map((row) => row.definition.title);
  const offers = await scopedDb.freeGameOffer.findMany({
    where: { communityId, startsAt: { lte: current }, endsAt: { gt: current } }, select: { title: true },
  });
  const ownedLabels = new Set([...allGames.values()].flatMap((game) => {
    const label = matchCatalogueLabelForGame(game);
    return label ? [label] : [];
  }));
  const freeLabels = freeGameLabelsFromOfferTitles(offers.map((offer) => offer.title))
    .filter((label) => !ownedLabels.has(label));
  const roleGenres = genresFromRoleIds(await towerGenreRoleIds(transaction, communityId, userId));
  const genres = [...new Set([
    ...selectEligibleGenreChallenges([
      ...playableAll.map((game) => ({ name: game.name })),
      ...offers.map((offer) => ({ name: offer.title, free: true })),
    ]).map((challenge) => challenge.genre as TowerChallengeGenre),
    ...roleGenres.genres,
  ])];
  const tiers: { candidates: TowerDrawCandidate[]; unPeuDeTout: boolean }[] = [
    { candidates: ownedGameCandidates(playableShared), unPeuDeTout: false },
    { candidates: freeGameCandidates(freeLabels, await knownCatalogueGameIds(scopedDb, freeLabels)), unPeuDeTout: false },
    { candidates: genreCandidates(genres), unPeuDeTout: false },
  ];
  if (roleGenres.allGenres || platformExcluded === 0) tiers.push({ candidates: allGenreCandidates(), unPeuDeTout: true });
  for (const tier of tiers) {
    const candidate = pickDrawCandidate(tier.candidates, playedTitles);
    if (candidate) return ensureCatalogueChallenge(scopedDb, { communityId, mode: "TEAM", candidate, unPeuDeTout: tier.unPeuDeTout });
  }
  return null;
}

export async function getTeamDailyTowerChallenge(input: unknown, deadline?: Date) {
  const parsed = teamChallengeSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, teamId } = parsed.data;
  const actor = { communityId, userId };
  return withTower(actor, async (scopedDb, transaction) => {
    const current = now();
    await setTowerStatementDeadline(transaction, deadline);
    const team = await scopedDb.communityTeam.findFirst({
      where: {
        id: teamId, communityId, community: { status: "ACTIVE", communityTeamsEnabled: true },
        members: { some: { userId, user: { memberships: { some: { communityId, status: "ACTIVE" } } } } },
      },
      select: {
        id: true, name: true, captainId: true, createdById: true,
        members: { where: { user: { memberships: { some: { communityId, status: "ACTIVE" } } } }, select: { userId: true } },
      },
    });
    if (!team) return { status: "UNAVAILABLE" } as const;
    const requestKey = "team-" + getTowerParisDayKey(current);
    await setTowerStatementDeadline(transaction, deadline);
    let attempt = await scopedDb.towerChallengeAttempt.findFirst({
      where: { communityId, teamId, requestKey },
      select: { id: true, userId: true, title: true, instructions: true, rewardFloors: true, status: true, assignedAt: true, expiresAt: true, submittedAt: true },
    });
    // Chemin commande (bouton Discord) : aucun défi d'équipe créé avant 18:00 Europe/Paris.
    if (!attempt && !isTowerTeamDailyDue(current)) return { status: "NOT_YET" } as const;
    // Interrupteur d'attribution quotidienne (28/11/2026) : éteint = le bouton ne crée aucun nouveau défi d'équipe ; un défi déjà attribué reste consultable.
    if (!attempt && process.env.TOWER_TEAM_DAILY_ENABLED !== "true") return { status: "DISABLED" } as const;
    if (!attempt) {
      await setTowerStatementDeadline(transaction, deadline);
      // Retour de Maxime : un défi d'équipe SANS jeu associé n'est plus jamais proposé (voir aussi l'attribution solo).
      const candidates = await scopedDb.towerChallengeDefinition.findMany({
        where: { communityId, active: true, mode: "TEAM", gameId: { not: null } },
        select: { id: true, title: true, instructions: true, rewardFloors: true, gameId: true },
      });
      // Aucun défi d'équipe impossible : au moins deux membres doivent pouvoir jouer le jeu (GAME_PLATFORMS_ENABLED).
      const playable = isGamePlatformsEnabled()
        ? await (async () => {
            const members = await scopedDb.user.findMany({ where: { id: { in: team.members.map(member => member.userId) } }, select: { availablePlatforms: true } });
            const byGame = await loadGamePlatforms(candidates.flatMap(candidate => candidate.gameId ? [candidate.gameId] : []));
            return filterChallengesPlayable(candidates, byGame, gamePlatforms => isPlayableByGroup(gamePlatforms, members.map(member => member.availablePlatforms)));
          })()
        : candidates;
      // Un défi d'équipe n'est attribué que pour un jeu possédé par au moins 2 membres actifs de l'équipe (de
      // préférence le plus partagé) : jamais un jeu qu'un seul membre possède.
      const ownedByMembers = await scopedDb.userGame.findMany({
        where: { userId: { in: team.members.map(member => member.userId) }, owned: true, gameId: { in: playable.flatMap(candidate => candidate.gameId ? [candidate.gameId] : []) } },
        select: { gameId: true },
      });
      const ownerCountByGameId = new Map<string, number>();
      for (const row of ownedByMembers) ownerCountByGameId.set(row.gameId, (ownerCountByGameId.get(row.gameId) ?? 0) + 1);
      const selected = selectTeamChallengeDefinition(playable, ownerCountByGameId, randomInt);
      let chosen: CatalogueChallenge | null = null;
      if (selected) {
        const game = await transaction.game.findUnique({ where: { id: selected.gameId as string }, select: { name: true } });
        chosen = {
          ...selected, measureKind: null, measureAppId: null, measureTarget: null, measureAchievement: null,
          attributedTitle: buildTowerChallengeTitle(game?.name ?? "", selected.title),
        };
      } else {
        // Repli catalogue #845/#846 : jeu partagé → gratuit → genre → « Un peu de tout ».
        chosen = await drawTeamCatalogueChallenge({
          scopedDb, transaction, communityId, userId, teamId, memberIds: team.members.map((member) => member.userId), current,
        });
      }
      if (!chosen) return { status: "NO_CHALLENGE" } as const;
      const assignedAt = current;
      await setTowerStatementDeadline(transaction, deadline);
      // #1242 : la tâche de 18 h, l'exécuteur et le bouton peuvent attribuer au même moment. `ON CONFLICT DO NOTHING`
      // puis relecture : le second attend la validation du premier et reprend son défi, au lieu d'un conflit d'unicité.
      await scopedDb.towerChallengeAttempt.createMany({
        data: [{
          ...actor, teamId, requestKey, definitionId: chosen.id, title: chosen.attributedTitle,
          instructions: chosen.instructions, rewardFloors: chosen.rewardFloors,
          assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * 3600000),
        }],
        skipDuplicates: true,
      });
      attempt = await scopedDb.towerChallengeAttempt.findUniqueOrThrow({
        where: { communityId_teamId_requestKey: { communityId, teamId, requestKey } },
        select: { id: true, userId: true, title: true, instructions: true, rewardFloors: true, status: true, assignedAt: true, expiresAt: true, submittedAt: true },
      });
    }
    await setTowerStatementDeadline(transaction, deadline);
    const metadata = await loadChallengeMeta(scopedDb, communityId, attempt.id);
    await setTowerStatementDeadline(transaction, deadline);
    const participation = await scopedDb.towerChallengeAttemptParticipant.findUnique({
        where: { attemptId_userId: { attemptId: attempt.id, userId } }, select: { rewardedAt: true, confirmedAt: true },
      });
    await setTowerStatementDeadline(transaction, deadline);
    const participants = await scopedDb.towerChallengeAttemptParticipant.count({ where: { communityId, attemptId: attempt.id, confirmedAt: { not: null } } });
    // Le capitaine voit les participants à confirmer (au plus 4 : une rangée de boutons Discord) ; les autres n'en voient aucun.
    const isCaptain = (team.captainId ?? team.createdById) === userId;
    const pendingParticipants = isCaptain
      ? await scopedDb.towerChallengeAttemptParticipant.findMany({
          where: { communityId, attemptId: attempt.id, confirmedAt: null }, orderBy: { joinedAt: "asc" }, take: 4,
          select: { userId: true, user: { select: { discordName: true } } },
        })
      : [];
    return {
      status: "TEAM_CHALLENGE" as const, team: { id: team.id, name: team.name, memberCount: team.members.length },
      attempt: { ...attempt, ...metadata }, participantCount: participants, joined: Boolean(participation),
      confirmed: Boolean(participation?.confirmedAt), isCaptain,
      pendingParticipants: pendingParticipants.map(row => ({ userId: row.userId, name: row.user.discordName })),
      pendingReward: attempt.status === "APPROVED" && Boolean(participation?.confirmedAt && !participation.rewardedAt),
    };
  }, deadline);
}

export async function listDiscordTowerTeams(input: unknown) {
  const parsed = actorSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const actor = parsed.data;
  return withTower(actor, async scopedDb => {
    const teams = await scopedDb.communityTeam.findMany({
      where: {
        communityId: actor.communityId, community: { communityTeamsEnabled: true, status: "ACTIVE" },
        members: { some: { userId: actor.userId, user: { memberships: { some: { communityId: actor.communityId, status: "ACTIVE" } } } } },
      },
      select: { id: true, name: true }, orderBy: { name: "asc" }, take: 25,
    });
    return { status: "TEAMS" as const, teams };
  });
}

export async function getTowerTeamDailyStates(input: unknown) {
  const parsed = actorSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const actor = parsed.data;
  return withTower(actor, async scopedDb => {
    const requestKey = "team-" + getTowerParisDayKey(now());
    const teams = await scopedDb.communityTeam.findMany({
      where: {
        communityId: actor.communityId, community: { communityTeamsEnabled: true, status: "ACTIVE" },
        members: { some: { userId: actor.userId, user: { memberships: { some: { communityId: actor.communityId, status: "ACTIVE" } } } } },
      },
      select: {
        id: true, name: true,
        members: { where: { user: { memberships: { some: { communityId: actor.communityId, status: "ACTIVE" } } } }, select: { userId: true } },
        towerChallengeAttempts: {
          where: { communityId: actor.communityId, requestKey }, take: 1,
          select: { id: true, userId: true, title: true, instructions: true, status: true, rewardFloors: true, expiresAt: true,
            participants: { select: { userId: true, rewardedAt: true, confirmedAt: true } } },
        },
      },
      orderBy: { name: "asc" }, take: 25,
    });
    const metadata = await Promise.all(teams.flatMap(team => team.towerChallengeAttempts.map(attempt => loadChallengeMeta(scopedDb, actor.communityId, attempt.id))));
    const metadataById = new Map(metadata.map(row => [row.id, row]));
    return { status: "TEAM_STATES" as const, teams: teams.map(team => ({
      id: team.id, name: team.name, memberCount: team.members.length,
      attempt: team.towerChallengeAttempts[0] ? {
        ...team.towerChallengeAttempts[0], ...metadataById.get(team.towerChallengeAttempts[0].id),
        participantCount: team.towerChallengeAttempts[0].participants.filter(participant => participant.confirmedAt).length,
        joined: team.towerChallengeAttempts[0].participants.some(participant => participant.userId === actor.userId),
        userRewarded: Boolean(team.towerChallengeAttempts[0].participants.find(participant => participant.userId === actor.userId)?.rewardedAt),
        rewardedCount: team.towerChallengeAttempts[0].participants.filter(participant => participant.rewardedAt).length,
        pendingReward: team.towerChallengeAttempts[0].status === "APPROVED"
          && team.towerChallengeAttempts[0].participants.some(participant => participant.userId === actor.userId && participant.confirmedAt && !participant.rewardedAt),
      } : null,
    })) };
  });
}

export async function joinTowerTeamChallenge(input: unknown) {
  const parsed = attemptSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, attemptId } = parsed.data;
  const actor = { communityId, userId };
  return withTower(actor, async scopedDb => {
    await scopedDb.$queryRaw`SELECT id FROM "TowerChallengeAttempt" WHERE id = ${attemptId} AND "communityId" = ${communityId} FOR UPDATE`;
    const attempt = await scopedDb.towerChallengeAttempt.findFirst({
      where: { id: attemptId, communityId, teamId: { not: null }, status: "ASSIGNED", expiresAt: { gt: now() },
        team: { community: { communityTeamsEnabled: true }, members: { some: { userId, user: { memberships: { some: { communityId, status: "ACTIVE" } } } } } },
      }, select: { id: true, teamId: true, userId: true, team: { select: { captainId: true, createdById: true } } },
    });
    if (!attempt?.teamId) return { status: "UNAVAILABLE" } as const;
    // Audit du 23/11/2026 (1.5) : le capitaine et l'auteur du défi sont confirmés d'office ; tout autre participant attend la
    // confirmation du capitaine et n'est pas récompensé d'ici là.
    const captainId = attempt.team?.captainId ?? attempt.team?.createdById ?? null;
    const confirmedAt = userId === captainId || userId === attempt.userId ? now() : null;
    const created = await scopedDb.towerChallengeAttemptParticipant.createMany({
      data: [{ communityId, attemptId, userId, confirmedAt }], skipDuplicates: true,
    });
    return { status: "JOINED" as const, teamId: attempt.teamId, replayed: created.count === 0, confirmed: confirmedAt !== null };
  });
}

/**
 * Le capitaine de l'équipe confirme un participant nommé d'un défi d'équipe (audit du 23/11/2026, constat 1.5). Capitaine =
 * `captainId`, à défaut le créateur de l'équipe. Un autre membre reçoit `NOT_CAPTAIN`. Rejouable sans effet.
 */
export async function confirmTowerTeamParticipant(input: unknown) {
  const parsed = confirmParticipantSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, attemptId, participantId } = parsed.data;
  const result = await withTower({ communityId, userId }, async scopedDb => {
    await scopedDb.$queryRaw`SELECT id FROM "TowerChallengeAttempt" WHERE id = ${attemptId} AND "communityId" = ${communityId} FOR UPDATE`;
    const attempt = await scopedDb.towerChallengeAttempt.findFirst({
      where: { id: attemptId, communityId, teamId: { not: null } },
      select: { id: true, teamId: true, status: true, team: { select: { captainId: true, createdById: true } } },
    });
    if (!attempt?.teamId) return { status: "UNAVAILABLE" } as const;
    const metadata = await loadChallengeMeta(scopedDb, communityId, attemptId);
    if (metadata.archivedAt) return { status: "ARCHIVED" } as const;
    const captainId = attempt.team?.captainId ?? attempt.team?.createdById ?? null;
    if (captainId !== userId) return { status: "NOT_CAPTAIN" } as const;
    // Confirmation possible seulement tant que le défi est en cours : après le résultat, la liste des récompensés est figée.
    if (attempt.status !== "ASSIGNED" && attempt.status !== "SUBMITTED") return { status: "CLOSED" } as const;
    const participant = await scopedDb.towerChallengeAttemptParticipant.findUnique({
      where: { attemptId_userId: { attemptId, userId: participantId } }, select: { confirmedAt: true },
    });
    if (!participant) return { status: "UNAVAILABLE" } as const;
    if (participant.confirmedAt) return { status: "CONFIRMED" as const, teamId: attempt.teamId, replayed: true };
    await scopedDb.towerChallengeAttemptParticipant.update({
      where: { attemptId_userId: { attemptId, userId: participantId } }, data: { confirmedAt: now() },
    });
    return { status: "CONFIRMED" as const, teamId: attempt.teamId, replayed: false };
  });
  // Journal des opérations sensibles (cahier §19.1) : une confirmation nouvelle décide qui sera récompensé ; un rejeu n'est pas journalisé.
  if (result.status === "CONFIRMED" && !result.replayed) {
    await recordSensitiveOperation({ actorId: userId, action: "tower.participant_confirm", communityId, target: participantId, outcome: "ok" });
  }
  return result;
}

async function assignDailyTowerTeamChallenges(deadline: Date) {
  // Lazy import avoids a module-initialization cycle with getTeamDailyTowerChallenge.
  const { assignDailyTowerTeamChallenges: assign } = await import("@/lib/tower-team-daily");
  return assign(deadline);
}

export async function submitTowerChallengeProof(input: unknown) {
  const parsed = proofSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, attemptId, proofText, proofChannelId, proofMessageId, publicationConsent } = parsed.data;
  return withTower({ communityId, userId }, async scopedDb => {
    await scopedDb.$queryRaw`SELECT id FROM "TowerChallengeAttempt" WHERE id = ${attemptId} AND "communityId" = ${communityId} FOR UPDATE`;
    const attempt = await scopedDb.towerChallengeAttempt.findFirst({ where: { id: attemptId, communityId } });
    if (!attempt) return { status: "UNAVAILABLE" } as const;
    if (attempt.teamId) {
      const participant = await scopedDb.towerChallengeAttemptParticipant.findUnique({ where: { attemptId_userId: { attemptId, userId } }, select: { confirmedAt: true } });
      if (!participant?.confirmedAt) return { status: "UNAVAILABLE" } as const;
    } else if (attempt.userId !== userId) return { status: "UNAVAILABLE" } as const;
    if (attempt.submittedAt) {
      if (attempt.proofText !== proofText || attempt.proofChannelId !== proofChannelId || attempt.proofMessageId !== proofMessageId) return { status: "CONFLICT" } as const;
      return { status: "SUBMITTED", replayed: true } as const;
    }
    if (attempt.status !== "ASSIGNED") return { status: "CLOSED" } as const;
    const metadata = await loadChallengeMeta(scopedDb, communityId, attemptId);
    // §9.1 : un défi qui accepte une preuve ancienne ne peut pas exiger le code généré à l'attribution.
    if (!metadata.allowsPastProof) {
      if (!metadata.proofCode) return { status: "PROOF_CODE_UNAVAILABLE" } as const;
      if (!towerProofSatisfiesCodeRule(proofText, metadata.proofCode)) return { status: "PROOF_CODE_REQUIRED" } as const;
    }
    const submittedAt = now();
    // Resoumission après un rejet sans quorum : nouvelle fenêtre de 48 h (resubmitUntil), l'attribution initiale reste inchangée.
    const inWindow = attempt.quorumResubmissions > 0 && attempt.resubmitUntil
      ? submittedAt < attempt.resubmitUntil
      : canSubmitChallengeProof(attempt.assignedAt, submittedAt) && submittedAt < attempt.expiresAt;
    if (!inWindow) return { status: "EXPIRED" } as const;
    if (attempt.teamId && await scopedDb.towerChallengeAttemptParticipant.count({ where: { communityId, attemptId, confirmedAt: { not: null } } }) < 2) {
      return { status: "TEAM_NEEDS_PARTICIPANTS" } as const;
    }
    await scopedDb.towerChallengeAttempt.update({ where: { id: attemptId }, data: {
      status: "SUBMITTED", submittedAt, proofText, proofChannelId, proofMessageId, publicationConsent,
    } });
    await enqueueTowerChallengeEvent(scopedDb, communityId, attemptId, "proof");
    return { status: "SUBMITTED", replayed: false } as const;
  });
}

/**
 * Dépôt de la preuve DEPUIS LE SITE (images déjà enregistrées dans `proofImages`) : l'auteur seul, défi solo, au moins une image,
 * même fenêtre et mêmes états que `submitTowerChallengeProof`. Aucun message Discord source : `proofChannelId` et `proofMessageId`
 * portent le marqueur du site, le bot publie lui-même le message de vote avec les images. Quand le défi exige le code de preuve, le site l'ajoute
 * au texte qui accompagne les images (le joueur n'a rien à recopier).
 */
export async function submitTowerChallengeProofFromSite(input: unknown) {
  const parsed = siteProofSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, attemptId, proofText: typed, publicationConsent } = parsed.data;
  return withTower({ communityId, userId }, async scopedDb => {
    await scopedDb.$queryRaw`SELECT id FROM "TowerChallengeAttempt" WHERE id = ${attemptId} AND "communityId" = ${communityId} FOR UPDATE`;
    const attempt = await scopedDb.towerChallengeAttempt.findFirst({ where: { id: attemptId, communityId } });
    if (!attempt || attempt.teamId || attempt.userId !== userId) return { status: "UNAVAILABLE" } as const;
    if (attempt.submittedAt) return { status: "ALREADY_SUBMITTED" } as const;
    if (attempt.status !== "ASSIGNED") return { status: "CLOSED" } as const;
    if (parseTowerProofImages(attempt.proofImages).length === 0) return { status: "NO_IMAGE" } as const;
    const metadata = await loadChallengeMeta(scopedDb, communityId, attemptId);
    if (!metadata.allowsPastProof && !metadata.proofCode) return { status: "PROOF_CODE_UNAVAILABLE" } as const;
    const proofText = [typed, metadata.allowsPastProof ? null : "Code de preuve : " + metadata.proofCode].filter(Boolean).join("\n") || "Preuve déposée depuis GameNight.";
    if (!metadata.allowsPastProof && !towerProofSatisfiesCodeRule(proofText, metadata.proofCode as string)) return { status: "PROOF_CODE_REQUIRED" } as const;
    const submittedAt = now();
    const inWindow = attempt.quorumResubmissions > 0 && attempt.resubmitUntil
      ? submittedAt < attempt.resubmitUntil
      : canSubmitChallengeProof(attempt.assignedAt, submittedAt) && submittedAt < attempt.expiresAt;
    if (!inWindow) return { status: "EXPIRED" } as const;
    await scopedDb.towerChallengeAttempt.update({ where: { id: attemptId }, data: {
      status: "SUBMITTED", submittedAt, proofText, proofChannelId: TOWER_SITE_PROOF_MARKER, proofMessageId: TOWER_SITE_PROOF_MARKER, publicationConsent,
    } });
    await enqueueTowerChallengeEvent(scopedDb, communityId, attemptId, "proof");
    return { status: "SUBMITTED", replayed: false } as const;
  });
}

// Écritures des images de preuve du site (appelées par `tower-proof-images.ts` ; règles et constantes : `tower-proof-images-shared.ts`).
export type TowerProofImageRegisterResult = { status: "ADDED"; images: TowerProofImage[] } | { status: "FULL" | "UNAVAILABLE" | "CLOSED" };

/** Compte, droits et fenêtre de dépôt, sous le verrou de la tentative : l'auteur seul, jamais plus de 3 images. */
export async function registerTowerProofImage(input: { communityId: string; userId: string; attemptId: string; image: TowerProofImage }): Promise<TowerProofImageRegisterResult> {
  const { communityId, userId, attemptId, image } = input;
  const result = await withTower({ communityId, userId }, async scopedDb => {
    await scopedDb.$queryRaw`SELECT id FROM "TowerChallengeAttempt" WHERE id = ${attemptId} AND "communityId" = ${communityId} FOR UPDATE`;
    const attempt = await scopedDb.towerChallengeAttempt.findFirst({ where: { id: attemptId, communityId },
      select: { userId: true, teamId: true, status: true, proofImages: true } });
    if (!attempt || attempt.teamId || attempt.userId !== userId) return { status: "UNAVAILABLE" } as const;
    if (attempt.status !== "ASSIGNED") return { status: "CLOSED" } as const;
    const images = parseTowerProofImages(attempt.proofImages);
    if (images.length >= TOWER_PROOF_IMAGE_MAX_COUNT) return { status: "FULL" } as const;
    const next = [...images, image];
    await scopedDb.towerChallengeAttempt.update({ where: { id: attemptId }, data: { proofImages: next as unknown as Prisma.InputJsonValue } });
    return { status: "ADDED", images: next } as const;
  });
  return result.status === "ADDED" || result.status === "FULL" || result.status === "CLOSED" ? result : { status: "UNAVAILABLE" };
}

export async function unregisterTowerProofImage(input: { communityId: string; userId: string; attemptId: string; path: string }): Promise<{ status: "REMOVED" | "UNAVAILABLE" | "CLOSED" }> {
  const { communityId, userId, attemptId, path } = input;
  const result = await withTower({ communityId, userId }, async scopedDb => {
    await scopedDb.$queryRaw`SELECT id FROM "TowerChallengeAttempt" WHERE id = ${attemptId} AND "communityId" = ${communityId} FOR UPDATE`;
    const attempt = await scopedDb.towerChallengeAttempt.findFirst({ where: { id: attemptId, communityId }, select: { userId: true, teamId: true, status: true, proofImages: true } });
    if (!attempt || attempt.teamId || attempt.userId !== userId) return { status: "UNAVAILABLE" } as const;
    if (attempt.status !== "ASSIGNED") return { status: "CLOSED" } as const;
    const images = parseTowerProofImages(attempt.proofImages);
    if (!images.some(image => image.path === path)) return { status: "UNAVAILABLE" } as const;
    const next = images.filter(image => image.path !== path);
    await scopedDb.towerChallengeAttempt.update({ where: { id: attemptId }, data: { proofImages: (next.length ? next : null) as unknown as Prisma.InputJsonValue } });
    return { status: "REMOVED" } as const;
  });
  return result.status === "REMOVED" || result.status === "CLOSED" ? { status: result.status } : { status: "UNAVAILABLE" };
}


export async function registerPrecheck(input: { communityId: string; userId: string; attemptId: string }): Promise<"FULL" | "UNAVAILABLE" | "CLOSED" | null> {
  const state = await withTower(input, async scopedDb => {
    const attempt = await scopedDb.towerChallengeAttempt.findFirst({ where: { id: input.attemptId, communityId: input.communityId }, select: { userId: true, teamId: true, status: true, proofImages: true } });
    if (!attempt || attempt.teamId || attempt.userId !== input.userId) return "UNAVAILABLE" as const;
    if (attempt.status !== "ASSIGNED") return "CLOSED" as const;
    return parseTowerProofImages(attempt.proofImages).length >= TOWER_PROOF_IMAGE_MAX_COUNT ? "FULL" as const : null;
  });
  if (state === null) return null;
  if (typeof state === "string") return state;
  return "UNAVAILABLE";
}

export async function voteTowerChallenge(input: unknown) {
  const parsed = voteSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, attemptId, approve } = parsed.data;
  return withTower({ communityId, userId }, async scopedDb => {
    await scopedDb.$queryRaw`SELECT id FROM "TowerChallengeAttempt" WHERE id = ${attemptId} AND "communityId" = ${communityId} FOR UPDATE`;
    const attempt = await scopedDb.towerChallengeAttempt.findFirst({ where: { id: attemptId, communityId } });
    if (!attempt) return { status: "UNAVAILABLE" } as const;
    const metadata = await loadChallengeMeta(scopedDb, communityId, attemptId);
    if (metadata.archivedAt) return { status: "ARCHIVED" } as const;
    if (attempt.userId === userId) return { status: "SELF_VOTE" } as const;
    if (attempt.teamId && await scopedDb.towerChallengeAttemptParticipant.findUnique({
      where: { attemptId_userId: { attemptId, userId } }, select: { userId: true },
    })) return { status: "SELF_VOTE" } as const;
    const createdAt = now();
    const discordVotes = isTowerDiscordVotesEnabled();
    {
      // Votants : compte GameNight actif depuis au moins 3 jours (Membership.joinedAt de la communauté), QUEL QUE SOIT l'interrupteur
      // des votes Discord (audit du 23/11/2026, constat 1.3 : interrupteur éteint, un faux compte votait dès son arrivée).
      const voter = await scopedDb.membership.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { status: true, joinedAt: true } });
      const eligibility = towerVoterEligibility({ status: voter?.status, joinedAt: voter?.joinedAt, now: createdAt });
      if (eligibility === "NOT_ACTIVE") return { status: "VOTER_NOT_ACTIVE" } as const;
      if (eligibility === "TOO_RECENT") return { status: "VOTER_TOO_RECENT" } as const;
    }
    if (attempt.status !== "SUBMITTED" || !attempt.submittedAt || createdAt < attempt.submittedAt) return { status: "CLOSED" } as const;
    let extended = attempt.voteExtendedAt !== null;
    const initialDeadline = challengeVoteDeadline(attempt.submittedAt);
    if (!extended && createdAt >= initialDeadline && createdAt < challengeVoteDeadline(attempt.submittedAt, true)) {
      // Prolongation unique de 24 h, enregistrée sous le verrou de la tentative, seulement sans quorum.
      const participants = attempt.teamId
        ? (await scopedDb.towerChallengeAttemptParticipant.findMany({ where: { communityId, attemptId }, select: { userId: true } })).map(p => p.userId)
        : [];
      const qualifying = await scopedDb.towerChallengeVote.count({ where: {
        communityId, attemptId, userId: { notIn: [attempt.userId, ...participants] }, createdAt: { gte: attempt.submittedAt, lt: initialDeadline },
      } });
      if (qualifying < TOWER_CHALLENGE_VOTE_QUORUM) {
        await scopedDb.towerChallengeAttempt.update({ where: { id: attemptId }, data: { voteExtendedAt: initialDeadline } });
        extended = true;
        await refreshTowerProofMessage(scopedDb, communityId, attemptId); // nouvelle échéance affichée
      }
    }
    if (createdAt >= challengeVoteDeadline(attempt.submittedAt, extended)) return { status: "CLOSED" } as const;
    const existing = await scopedDb.towerChallengeVote.findUnique({ where: { attemptId_userId: { attemptId, userId } } });
    if (existing && existing.approve === approve) return { status: "VOTED", replayed: true } as const;
    if (existing) {
      if (!discordVotes) return { status: "ALREADY_VOTED" } as const;
      // Vote modifiable jusqu'à l'échéance : createdAt d'origine conservé (le décompte du quorum ne bouge pas), un seul vote par personne.
      await scopedDb.towerChallengeVote.update({ where: { attemptId_userId: { attemptId, userId } }, data: { approve } });
      await refreshTowerProofMessage(scopedDb, communityId, attemptId);
      return { status: "VOTE_CHANGED" } as const;
    }
    await scopedDb.towerChallengeVote.create({ data: { communityId, userId, attemptId, approve, createdAt } });
    await refreshTowerProofMessage(scopedDb, communityId, attemptId);
    return { status: "VOTED", replayed: false } as const;
  });
}

export async function submitTowerChallengeAppeal(input: unknown) {
  const parsed = appealSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, attemptId, reason } = parsed.data;
  return withTower({ communityId, userId }, async scopedDb => {
    await lockArbiterConfiguration(scopedDb, communityId);
    const [attempt] = await scopedDb.$queryRaw<{
      id: string; userId: string; status: string; announcedAt: Date | null; archivedAt: Date | null;
    }[]>`
      SELECT a.id, a."userId", a.status, a."archivedAt", notice."announcedAt" FROM "TowerChallengeAttempt" a
      ${towerRejectionAnnouncementJoin(communityId)}
      WHERE a.id = ${attemptId} AND a."communityId" = ${communityId} FOR UPDATE OF a
    `;
    if (!attempt || attempt.userId !== userId) return { status: "UNAVAILABLE" } as const;
    if (attempt.status !== "REJECTED" || attempt.archivedAt) return { status: "CLOSED" } as const;
    const current = now();
    if (!attempt.announcedAt || attempt.announcedAt > current) return { status: "AWAITING_ANNOUNCEMENT" } as const;
    if (!isTowerChallengeAppealWindowOpen(attempt.announcedAt, current)) return { status: "WINDOW_CLOSED" } as const;
    const author = await scopedDb.membership.findFirst({ where: {communityId, userId, status: "ACTIVE"} });
    const needsArbiter = author?.role === "OWNER" || author?.role === "ADMIN";
    const arbiterUserId = needsArbiter ? await currentArbiter(scopedDb, communityId) : null;
    if (needsArbiter && !arbiterUserId) return {status: "ARBITER_NOT_CONFIGURED"} as const;
    const id = randomUUID();
    const created = await scopedDb.$queryRaw<{ id: string }[]>`
      INSERT INTO "TowerChallengeAppeal" (
        id, "communityId", "attemptId", "authorUserId", reason, "createdAt", "dueAt", status, "arbiterUserId"
      ) VALUES (
        ${id}, ${communityId}, ${attemptId}, ${userId}, ${reason}, ${current},
        ${new Date(attempt.announcedAt.getTime() + TOWER_CHALLENGE_APPEAL_WINDOW_MS)}, 'OPEN', ${arbiterUserId}
      ) ON CONFLICT ("communityId", "attemptId") DO NOTHING
      RETURNING id
    `;
    return created.length ? { status: "APPEAL_SUBMITTED" } as const : { status: "ALREADY_APPEALED" } as const;
  });
}

export async function getTowerChallengeStaffQueue(input: unknown) {
  const parsed = actorSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId } = parsed.data;
  return withTower({ communityId, userId }, async scopedDb => {
    const [membership] = await scopedDb.$queryRaw<{ role: string }[]>`
      SELECT role FROM "Membership" WHERE "communityId" = ${communityId} AND "userId" = ${userId} AND status = 'ACTIVE'
    `;
    const isStaff = membership?.role === "ADMIN" || membership?.role === "OWNER";
    const proofs = isStaff ? await scopedDb.$queryRaw<{
      id: string; title: string; userId: string; discordName: string; teamId: string | null; teamName: string | null;
      proofText: string | null; proofChannelId: string | null; proofMessageId: string | null;
      submittedAt: Date; staffReportedAt: Date; archivedAt: Date | null;
    }[]>`
      SELECT a.id, a.title, a."userId", u."discordName", a."teamId", t.name AS "teamName",
        a."proofText", a."proofChannelId", a."proofMessageId", a."submittedAt", a."staffReportedAt", a."archivedAt"
      FROM "TowerChallengeAttempt" a
      JOIN "User" u ON u.id = a."userId"
      LEFT JOIN "CommunityTeam" t ON t.id = a."teamId" AND t."communityId" = a."communityId"
      WHERE a."communityId" = ${communityId} AND a.status = 'SUBMITTED' AND a."staffReportedAt" IS NOT NULL
      ORDER BY a."archivedAt" NULLS FIRST, a."staffReportedAt", a.id LIMIT 50
    ` : [];
    const appeals = await scopedDb.$queryRaw<{
      id: string; attemptId: string; authorUserId: string; authorName: string; reason: string; createdAt: Date;
      dueAt: Date; arbiterUserId: string | null; title: string; proofText: string | null;
      proofChannelId: string | null; proofMessageId: string | null; authorRole: string;
    }[]>`
      SELECT appeal.id, appeal."attemptId", appeal."authorUserId", author."discordName" AS "authorName",
        appeal.reason, appeal."createdAt", appeal."dueAt", appeal."arbiterUserId", a.title,
        a."proofText", a."proofChannelId", a."proofMessageId", COALESCE(author_membership.role, 'MEMBER') AS "authorRole"
      FROM "TowerChallengeAppeal" appeal
      JOIN "TowerChallengeAttempt" a ON a.id = appeal."attemptId" AND a."communityId" = appeal."communityId"
      JOIN "User" author ON author.id = appeal."authorUserId"
      LEFT JOIN "Membership" author_membership ON author_membership."communityId" = appeal."communityId"
        AND author_membership."userId" = appeal."authorUserId" AND author_membership.status = 'ACTIVE'
      WHERE appeal."communityId" = ${communityId} AND appeal.status = 'OPEN' AND appeal."authorUserId" <> ${userId}
        AND (
          appeal."arbiterUserId" = ${userId}
          OR (
            ${isStaff} AND appeal."arbiterUserId" IS NULL AND appeal."authorUserId" <> ${userId}
            AND COALESCE(author_membership.role, 'MEMBER') NOT IN ('ADMIN', 'OWNER')
            AND NOT EXISTS (SELECT 1 FROM "TowerChallengeAttemptParticipant" p
              WHERE p."communityId" = appeal."communityId" AND p."attemptId" = appeal."attemptId" AND p."userId" = ${userId})
            AND NOT EXISTS (SELECT 1 FROM "TowerChallengeVote" v
              WHERE v."communityId" = appeal."communityId" AND v."attemptId" = appeal."attemptId" AND v."userId" = ${userId})
          )
        )
      ORDER BY appeal."createdAt", appeal.id LIMIT 50
    `;
    // L'arbitre garde la page après sa décision (liste vide), au lieu d'un « introuvable ».
    if (!isStaff && appeals.length === 0
      && !await scopedDb.towerChallengeAppeal.findFirst({ where: { communityId, arbiterUserId: userId }, select: { id: true } })) {
      return { status: "FORBIDDEN" } as const;
    }
    return { status: "STAFF_QUEUE" as const, isStaff, viewerRole: membership?.role ?? "MEMBER", proofs, appeals };
  });
}

// Anciennes entrées de nomination par dossier : toujours fermées côté serveur.
export async function getTowerChallengeArbiterCandidates(input: unknown) { void input; return { status: "FORBIDDEN" } as const; }
export async function appointTowerChallengeArbiter(input: unknown) { void input; return { status: "FORBIDDEN" } as const; }

async function lockArbiterConfiguration(scopedDb: Prisma.TransactionClient, communityId: string) {
  await scopedDb.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'tower-arbiter:' + communityId}, 0))`;
}

async function currentArbiter(scopedDb: Prisma.TransactionClient, communityId: string) {
  const [row] = await scopedDb.$queryRaw<{ arbiterUserId: string }[]>`
    SELECT "arbiterUserId" FROM "TowerArbiterConfigurationChange"
    WHERE "communityId" = ${communityId} ORDER BY id DESC LIMIT 1
  `;
  return row?.arbiterUserId ?? null;
}

export async function configureTowerChallengeArbiter(input: unknown) {
  const parsed = arbiterConfigurationSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const {communityId, userId, arbiterUserId} = parsed.data;
  return withTower({communityId, userId}, async scopedDb => {
    await lockArbiterConfiguration(scopedDb, communityId);
    const owner = await scopedDb.membership.findFirst({ where: { communityId, userId, status: "ACTIVE", role: "OWNER" } });
    if (!owner) return { status: "FORBIDDEN" } as const;
    const [open] = await scopedDb.$queryRaw<{ present: boolean }[]>`SELECT EXISTS(SELECT 1 FROM "TowerChallengeAppeal" WHERE "communityId"=${communityId} AND status='OPEN') AS present`;
    if (open.present) return { status: "CONFIGURATION_LOCKED" } as const;
    const candidate = await scopedDb.membership.findFirst({ where: { communityId, userId: arbiterUserId, status: "ACTIVE", role: "MEMBER" } });
    if (!candidate || userId === arbiterUserId) return { status: "ARBITER_INELIGIBLE" } as const;
    const previous = await currentArbiter(scopedDb, communityId);
    if (previous === arbiterUserId) return { status: "UNCHANGED" } as const;
    await scopedDb.towerArbiterConfigurationChange.create({ data: { communityId, previousArbiterUserId: previous, arbiterUserId, changedByUserId: userId } });
    return { status: "ARBITER_CONFIGURED" } as const;
  });
}

export async function getTowerChallengeArbiterConfiguration(input: unknown) {
  const parsed = actorSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId } = parsed.data;
  return withTower({communityId, userId}, async scopedDb => {
    const owner = await scopedDb.membership.findFirst({ where: { communityId, userId, status: "ACTIVE", role: "OWNER" } });
    if (!owner) return { status: "FORBIDDEN" } as const;
    const [open] = await scopedDb.$queryRaw<{ present: boolean }[]>`SELECT EXISTS(SELECT 1 FROM "TowerChallengeAppeal" WHERE "communityId"=${communityId} AND status='OPEN') AS present`;
    const history = await scopedDb.towerArbiterConfigurationChange.findMany({ where: { communityId }, orderBy: { id: "desc" }, take: 20, select: { arbiterUserId: true, previousArbiterUserId: true, changedByUserId: true, createdAt: true } });
    const candidates = await scopedDb.membership.findMany({ where: { communityId, status: "ACTIVE", role: "MEMBER" }, select: { userId: true, user: { select: { discordName: true } } }, orderBy: { userId: "asc" } });
    return { status: "ARBITER_CONFIGURATION" as const, arbiterUserId: history[0]?.arbiterUserId ?? null, locked: open.present, history, candidates: candidates.map(c => ({userId: c.userId, discordName: c.user.discordName})) };
  });
}

export async function decideTowerChallengeAppeal(input: unknown) {
  const parsed = appealDecisionSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, appealId, decision, decisionReason } = parsed.data;
  return withTower({ communityId, userId }, async scopedDb => {
    const [appeal] = await scopedDb.$queryRaw<{
      id: string; attemptId: string; authorUserId: string; arbiterUserId: string | null; status: string; authorRole: string;
    }[]>`
      SELECT appeal.id, appeal."attemptId", appeal."authorUserId", appeal."arbiterUserId", appeal.status,
        COALESCE(author_membership.role, 'MEMBER') AS "authorRole"
      FROM "TowerChallengeAppeal" appeal
      LEFT JOIN "Membership" author_membership ON author_membership."communityId" = appeal."communityId"
        AND author_membership."userId" = appeal."authorUserId" AND author_membership.status = 'ACTIVE'
      WHERE appeal.id = ${appealId} AND appeal."communityId" = ${communityId} FOR UPDATE OF appeal
    `;
    if (!appeal) return { status: "UNAVAILABLE" } as const;
    if (appeal.status !== "OPEN") return { status: "ALREADY_DECIDED" } as const;
    if (appeal.arbiterUserId !== null || ["ADMIN", "OWNER"].includes(appeal.authorRole)) {
      const configured = await currentArbiter(scopedDb, communityId);
      if (!configured || configured !== appeal.arbiterUserId) return {status:"FORBIDDEN"} as const;
    }
    const [attempt] = await scopedDb.$queryRaw<{
      id: string; userId: string; teamId: string | null; status: string; rewardFloors: number;
      rewardedAt: Date | null; archivedAt: Date | null;
    }[]>`
      SELECT id, "userId", "teamId", status, "rewardFloors", "rewardedAt", "archivedAt"
      FROM "TowerChallengeAttempt" WHERE id = ${appeal.attemptId} AND "communityId" = ${communityId} FOR UPDATE
    `;
    if (!attempt || attempt.userId !== appeal.authorUserId) return { status: "UNAVAILABLE" } as const;
    const [reviewer] = await scopedDb.$queryRaw<{ role: string }[]>`
      SELECT role FROM "Membership" WHERE "communityId" = ${communityId} AND "userId" = ${userId} AND status = 'ACTIVE'
    `;
    if (!reviewer) return { status: "FORBIDDEN" } as const;
    const [involvement] = await scopedDb.$queryRaw<{ participant: boolean; voted: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "TowerChallengeAttemptParticipant" p
        WHERE p."communityId" = ${communityId} AND p."attemptId" = ${attempt.id} AND p."userId" = ${userId}) AS participant,
        EXISTS (SELECT 1 FROM "TowerChallengeVote" v
        WHERE v."communityId" = ${communityId} AND v."attemptId" = ${attempt.id} AND v."userId" = ${userId}) AS voted
    `;
    if (!canReviewTowerChallengeAppeal({
      reviewerId: userId,
      reviewerRole: reviewer.role as "MEMBER" | "ADMIN" | "OWNER",
      authorId: appeal.authorUserId,
      authorRole: appeal.authorRole as "MEMBER" | "ADMIN" | "OWNER",
      arbiterId: appeal.arbiterUserId,
      isParticipant: Boolean(involvement?.participant),
      hasVoted: Boolean(involvement?.voted),
    })) return { status: "FORBIDDEN" } as const;
    if (attempt.status !== "REJECTED" || attempt.rewardedAt || attempt.archivedAt) return { status: "CLOSED" } as const;
    const current = now();
    if (decision === "OVERTURNED") {
      if (attempt.teamId === null) {
        const actor = { communityId, userId: attempt.userId };
        await lockProgress(scopedDb, actor);
        if (!canReceiveChallengeReward(await rewardedTowerCompletions(scopedDb, actor, current), current)) {
          return { status: "DAILY_LIMIT" } as const;
        }
        const updated = await scopedDb.$executeRaw`
          UPDATE "TowerChallengeAttempt" SET status = 'APPROVED', "rewardedAt" = ${current}
          WHERE id = ${attempt.id} AND "communityId" = ${communityId} AND status = 'REJECTED' AND "rewardedAt" IS NULL
        `;
        if (!updated) return { status: "CLOSED" } as const;
        await scopedDb.towerChallengeProgress.update({
          where: { communityId_userId: actor }, data: { floorsClimbed: { increment: BigInt(attempt.rewardFloors) } },
        });
      } else {
        const participants = await scopedDb.towerChallengeAttemptParticipant.findMany({
          where: { communityId, attemptId: attempt.id }, orderBy: { userId: "asc" }, select: { userId: true },
        });
        if (!participants.length) return { status: "NO_PARTICIPANTS" } as const;
        const updated = await scopedDb.$executeRaw`
          UPDATE "TowerChallengeAttempt" SET status = 'APPROVED', "rewardedAt" = ${current}
          WHERE id = ${attempt.id} AND "communityId" = ${communityId} AND status = 'REJECTED' AND "rewardedAt" IS NULL
        `;
        if (!updated) return { status: "CLOSED" } as const;
        for (const participant of participants) {
          await awardTeamParticipant(scopedDb, { communityId, attemptId: attempt.id, userId: participant.userId }, current);
        }
      }
      await enqueueTowerChallengeEvent(scopedDb, communityId, attempt.id, "success");
    }
    if (decision === "OVERTURNED") {
      await scopedDb.$executeRaw`
        UPDATE "TowerChallengeAppeal" SET status = 'OVERTURNED', "reviewerUserId" = ${userId},
          "decisionReason" = ${decisionReason}, "decidedAt" = ${current}
        WHERE id = ${appealId} AND "communityId" = ${communityId} AND status = 'OPEN'
      `;
    } else {
      await scopedDb.$executeRaw`
        UPDATE "TowerChallengeAppeal" SET status = 'UPHELD', "reviewerUserId" = ${userId},
          "decisionReason" = ${decisionReason}, "decidedAt" = ${current}
        WHERE id = ${appealId} AND "communityId" = ${communityId} AND status = 'OPEN'
      `;
    }
    return { status: decision === "OVERTURNED" ? "APPEAL_OVERTURNED" : "APPEAL_UPHELD" } as const;
  });
}

async function awardTeamParticipant(scopedDb: Prisma.TransactionClient, input: { communityId: string; attemptId: string; userId: string }, current: Date) {
  const { communityId, attemptId, userId } = input;
  await scopedDb.$queryRaw`SELECT "attemptId" FROM "TowerChallengeAttemptParticipant" WHERE "communityId" = ${communityId} AND "attemptId" = ${attemptId} AND "userId" = ${userId} FOR UPDATE`;
  const participation = await scopedDb.towerChallengeAttemptParticipant.findUnique({
    where: { attemptId_userId: { attemptId, userId } }, select: { rewardedAt: true, confirmedAt: true },
  });
  if (!participation || participation.rewardedAt) return false;
  // Audit du 23/11/2026 (1.5) : un participant que le capitaine n'a pas confirmé n'est jamais récompensé.
  if (!participation.confirmedAt) return false;
  const actor = { communityId, userId };
  const member = await scopedDb.membership.findUnique({ where: { communityId_userId: actor }, select: { status: true } });
  if (member?.status !== "ACTIVE") return false;
  await lockProgress(scopedDb, actor);
  if (!canReceiveChallengeReward(await rewardedTowerCompletions(scopedDb, actor, current), current)) return false;
  // Plafond d'équipe : au plus 3 récompenses d'équipe par personne et par jour de Paris (sans erreur bloquante pour l'équipe).
  const teamRewards = await scopedDb.towerChallengeAttemptParticipant.findMany({
    where: { ...actor, rewardedAt: { gte: new Date(current.getTime() - 48 * 3600000), lte: current } }, select: { rewardedAt: true },
  });
  if (!canReceiveTeamReward(teamRewards.flatMap(row => row.rewardedAt ? [row.rewardedAt] : []), current)) return false;
  const attempt = await scopedDb.towerChallengeAttempt.findFirst({ where: { id: attemptId, communityId, status: "APPROVED", teamId: { not: null } }, select: { rewardFloors: true } });
  if (!attempt) return false;
  await scopedDb.towerChallengeProgress.update({ where: { communityId_userId: actor }, data: { floorsClimbed: { increment: BigInt(attempt.rewardFloors) } } });
  await scopedDb.towerChallengeAttemptParticipant.update({
    where: { attemptId_userId: { attemptId, userId } }, data: { rewardedAt: current },
  });
  return true;
}

export async function settleTowerChallenge(input: unknown) {
  const parsed = attemptSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, attemptId } = parsed.data;
  const actor = { communityId, userId };
  return withTower(actor, async scopedDb => {
    await scopedDb.$queryRaw`SELECT id FROM "TowerChallengeAttempt" WHERE id = ${attemptId} AND "communityId" = ${communityId} FOR UPDATE`;
    const attempt = await scopedDb.towerChallengeAttempt.findFirst({ where: { id: attemptId, communityId } });
    if (!attempt) return { status: "UNAVAILABLE" } as const;
    const metadata = await loadChallengeMeta(scopedDb, communityId, attemptId);
    if (metadata.archivedAt) return { status: "ARCHIVED" } as const;
    const participants = attempt.teamId
      ? await scopedDb.towerChallengeAttemptParticipant.findMany({ where: { communityId, attemptId }, orderBy: { userId: "asc" }, select: { userId: true } })
      : [];
    if (attempt.teamId ? !participants.some(participant => participant.userId === userId) : attempt.userId !== userId) return { status: "UNAVAILABLE" } as const;
    if (!attempt.teamId) await lockProgress(scopedDb, actor);
    if (attempt.status === "APPROVED") {
      if (!attempt.teamId) return { status: "APPROVED", rewardFloors: attempt.rewardFloors, replayed: true } as const;
      let rewardedMembers = 0;
      for (const participant of participants) if (await awardTeamParticipant(scopedDb, { communityId, attemptId, userId: participant.userId }, now())) rewardedMembers++;
      const pendingRewards = await scopedDb.towerChallengeAttemptParticipant.count({ where: { communityId, attemptId, rewardedAt: null, confirmedAt: { not: null } } });
      const ownReward = await scopedDb.towerChallengeAttemptParticipant.findUnique({ where: { attemptId_userId: { attemptId, userId } }, select: { rewardedAt: true } });
      return { status: "APPROVED", rewardFloors: attempt.rewardFloors, rewardedMembers, pendingRewards, userRewarded: Boolean(ownReward?.rewardedAt), replayed: true } as const;
    }
    if (attempt.status === "REJECTED") return { status: "REJECTED" } as const;
    if (!attempt.submittedAt) return { status: "NO_PROOF" } as const;
    const current = now();
    const votes = await scopedDb.towerChallengeVote.findMany({ where: { attemptId, communityId, ...(participants.length ? { userId: { notIn: participants.map(participant => participant.userId) } } : {}) }, select: { userId: true, approve: true, createdAt: true } });
    const ballots = votes.map(vote => ({ voterId: vote.userId, approve: vote.approve, votedAt: vote.createdAt }));
    let extended = attempt.voteExtendedAt !== null;
    let result = evaluateChallengeVote({ authorId: attempt.userId, openedAt: attempt.submittedAt, now: current, votes: ballots, extended, earlyClose: isEarlyVoteCloseEnabled() });
    if (result.status === "EXTEND") {
      // Sans quorum à 24 h : une seule prolongation de 24 h, jamais renouvelée.
      await scopedDb.$executeRaw`
        UPDATE "TowerChallengeAttempt" SET "voteExtendedAt" = ${challengeVoteDeadline(attempt.submittedAt)}
        WHERE id = ${attemptId} AND "communityId" = ${communityId} AND status = 'SUBMITTED' AND "voteExtendedAt" IS NULL
      `;
      extended = true;
      result = evaluateChallengeVote({ authorId: attempt.userId, openedAt: attempt.submittedAt, now: current, votes: ballots, extended, earlyClose: isEarlyVoteCloseEnabled() });
      await refreshTowerProofMessage(scopedDb, communityId, attemptId); // nouvelle échéance affichée
    }
    if (result.status === "OPEN") return result;
    if (result.status === "EXTEND") throw new Error("Prolongation du vote incohérente");
    if (result.status === "NO_QUORUM") {
      // Rejet sans pénalité : ni étage retiré, ni quota consommé (lastSoloClaimAt et assignedAt intacts), ni blocage.
      if (canResubmitAfterNoQuorum(attempt.quorumResubmissions)) {
        await scopedDb.towerChallengeVote.deleteMany({ where: { communityId, attemptId } });
        const resubmitUntil = new Date(current.getTime() + 48 * 3600000);
        const reset = await scopedDb.$executeRaw`
          UPDATE "TowerChallengeAttempt" SET status = 'ASSIGNED', "submittedAt" = NULL, "proofText" = NULL,
            "proofChannelId" = NULL, "proofMessageId" = NULL, "proofCode" = NULL, "publicationConsent" = false,
            "voteExtendedAt" = NULL, "quorumResubmissions" = "quorumResubmissions" + 1, "resubmitUntil" = ${resubmitUntil}
          WHERE id = ${attemptId} AND "communityId" = ${communityId} AND status = 'SUBMITTED' AND "quorumResubmissions" = ${attempt.quorumResubmissions}
        `;
        if (!reset) return { status: "CLOSED" } as const;
        await loadChallengeMeta(scopedDb, communityId, attemptId); // nouveau code TWR dès la resoumission ouverte
        await refreshTowerProofMessage(scopedDb, communityId, attemptId, attempt.quorumResubmissions); // ancien message : vote clos sans quorum
        return { status: "NO_QUORUM_RESUBMIT", resubmitUntil } as const;
      }
      await scopedDb.$executeRaw`
        UPDATE "TowerChallengeAttempt" SET status = 'REJECTED', "rejectedAt" = COALESCE("rejectedAt", ${current})
        WHERE id = ${attemptId} AND "communityId" = ${communityId} AND status = 'SUBMITTED'
      `;
      await enqueueTowerChallengeEvent(scopedDb, communityId, attemptId, "rejection");
      return { status: "REJECTED", noQuorum: true } as const;
    }
    if (result.status === "REJECTED") {
      await scopedDb.$executeRaw`
        UPDATE "TowerChallengeAttempt" SET status = 'REJECTED', "rejectedAt" = COALESCE("rejectedAt", ${current})
        WHERE id = ${attemptId} AND "communityId" = ${communityId} AND status = 'SUBMITTED'
      `;
      await enqueueTowerChallengeEvent(scopedDb, communityId, attemptId, "rejection");
      return { status: "REJECTED" } as const;
    }
    if (!attempt.teamId) {
      if (!canReceiveChallengeReward(await rewardedTowerCompletions(scopedDb, actor, current), current)) return { status: "DAILY_LIMIT" } as const;
      await scopedDb.towerChallengeProgress.update({ where: { communityId_userId: actor }, data: { floorsClimbed: { increment: BigInt(attempt.rewardFloors) } } });
    }
    await scopedDb.towerChallengeAttempt.update({ where: { id: attemptId }, data: { status: "APPROVED", rewardedAt: current } });
    let rewardedMembers = 0;
    if (attempt.teamId) for (const participant of participants) {
      if (await awardTeamParticipant(scopedDb, { communityId, attemptId, userId: participant.userId }, current)) rewardedMembers++;
    }
    await enqueueTowerChallengeEvent(scopedDb, communityId, attemptId, "success");
    const pendingRewards = attempt.teamId
      ? await scopedDb.towerChallengeAttemptParticipant.count({ where: { communityId, attemptId, rewardedAt: null, confirmedAt: { not: null } } }) : 0;
    const ownReward = attempt.teamId
      ? await scopedDb.towerChallengeAttemptParticipant.findUnique({ where: { attemptId_userId: { attemptId, userId } }, select: { rewardedAt: true } })
      : null;
    return { status: "APPROVED", rewardFloors: attempt.rewardFloors, rewardedMembers, pendingRewards,
      ...(attempt.teamId ? { userRewarded: Boolean(ownReward?.rewardedAt) } : {}), replayed: false } as const;
  });
}


// L'appelant est l'endpoint Discord après signature et validation du contexte serveur.
export async function resolveTowerDiscordActor(input: unknown): Promise<Actor | null> {
  const parsed = z.object({
    guildId: z.string().regex(/^[0-9]{16,20}$/),
    discordId: z.string().regex(/^[0-9]{16,20}$/),
    username: z.string().trim().min(1).max(100),
  }).safeParse(input);
  if (!parsed.success || process.env.TOWER_CHALLENGES_ENABLED !== "true") return null;
  const { guildId, discordId, username } = parsed.data;
  return prisma.$transaction(async tx => {
    const [community] = await tx.$queryRaw<{ id: string; status: string; towerChallengesEnabled: boolean }[]>`
      SELECT id, status, "towerChallengesEnabled" FROM "Community"
      WHERE "discordGuildId" = ${guildId} FOR SHARE
    `;
    if (community?.status !== "ACTIVE" || !community.towerChallengesEnabled) return null;
    const user = await tx.user.upsert({
      where: { discordId }, update: {},
      create: { discordId, discordName: username }, select: { id: true },
    });
    const actor = { communityId: community.id, userId: user.id };
    const member = await tx.membership.upsert({
      where: { communityId_userId: actor }, update: {},
      create: { ...actor, role: "MEMBER", status: "ACTIVE" }, select: { status: true },
    });
    return member.status === "ACTIVE" ? actor : null;
  }, { timeout: 15000, maxWait: 10000 });
}

export async function getTowerChallengeState(input: unknown) {
  const parsed = actorSchema.extend({ attemptId: id.optional() }).safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, attemptId } = parsed.data;
  return withTower({ communityId, userId }, async scopedDb => {
    const [progress, attempts] = await Promise.all([
      scopedDb.towerChallengeProgress.findUnique({ where: { communityId_userId: { communityId, userId } } }),
      scopedDb.towerChallengeAttempt.findMany({
        // Défis SOLO seulement : un défi de famille porte aussi le `userId` de son responsable.
        where: { communityId, userId, teamId: null, ...(attemptId ? { id: attemptId } : {}) },
        orderBy: [{ assignedAt: "desc" }, { id: "desc" }], take: 5,
        select: { id: true, title: true, instructions: true, status: true, rewardFloors: true,
          assignedAt: true, expiresAt: true, submittedAt: true, proofChannelId: true, proofMessageId: true, proofImages: true,
          measureKind: true, measureStatus: true, measureValue: true, measureTarget: true, autoValidatedAt: true },
      }),
    ]);
    const metadata = await Promise.all(attempts.map(attempt => loadChallengeMeta(scopedDb, communityId, attempt.id)));
    const metadataById = new Map(metadata.map(row => [row.id, row]));
    return {
      status: "STATE",
      floor: ((progress?.floorsClimbed ?? BigInt(0)) + BigInt(1)).toString(),
      attempts: attempts.map(attempt => ({ ...attempt, ...metadataById.get(attempt.id) })),
    } as const;
  });
}

export async function getTowerChallengeAppealableAttempts(input: unknown) {
  const parsed = actorSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId } = parsed.data;
  return withTower({ communityId, userId }, async scopedDb => {
    const current = now();
    const attempts = await scopedDb.$queryRaw<{
      id: string; title: string; rejectedAt: Date; announcedAt: Date; teamName: string | null;
    }[]>`
      SELECT a.id, a.title, a."rejectedAt", notice."announcedAt", team.name AS "teamName"
      FROM "TowerChallengeAttempt" a
      ${towerRejectionAnnouncementJoin(communityId)}
      LEFT JOIN "CommunityTeam" team ON team.id = a."teamId" AND team."communityId" = a."communityId"
      LEFT JOIN "TowerChallengeAppeal" appeal ON appeal."communityId" = a."communityId" AND appeal."attemptId" = a.id
      WHERE a."communityId" = ${communityId} AND a."userId" = ${userId} AND a.status = 'REJECTED'
        AND notice."announcedAt" > ${new Date(current.getTime() - TOWER_CHALLENGE_APPEAL_WINDOW_MS)} AND notice."announcedAt" <= ${current}
        AND a."archivedAt" IS NULL AND appeal.id IS NULL
      ORDER BY notice."announcedAt" DESC, a.id LIMIT 25
    `;
    return { status: "APPEALABLE_ATTEMPTS" as const, attempts };
  });
}


/** Contestations du joueur (#1217) : celles en cours, et les décisions des 14 derniers jours avec leur motif. */
export async function getTowerChallengeOwnAppeals(input: unknown) {
  const parsed = actorSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId } = parsed.data;
  return withTower({ communityId, userId }, async scopedDb => {
    const appeals = await scopedDb.towerChallengeAppeal.findMany({
      where: { communityId, authorUserId: userId, OR: [{ status: "OPEN" }, { decidedAt: { gt: new Date(now().getTime() - 14 * 86_400_000) } }] },
      orderBy: { createdAt: "desc" }, take: 10,
      select: { id: true, status: true, decisionReason: true, attempt: { select: { title: true } } },
    });
    return { status: "OWN_APPEALS" as const, appeals };
  });
}

// Même déclencheur que la file de notifications ; aucun nouveau service à héberger.
export async function settleDueTowerChallenges(deadline: Date) {
  const summary = { processed: 0, failed: 0, reported: 0, archived: 0, announcementsQueued: 0 };
  const guildId = process.env.TOWER_DISCORD_GUILD_ID;
  if (process.env.TOWER_CHALLENGES_ENABLED !== "true" || !/^[0-9]{16,20}$/.test(guildId ?? "")
    || !Number.isFinite(deadline.getTime()) || Date.now() >= deadline.getTime()) return summary;
  const current = now();
  // Décision du 17/11/2026 : pas d'attribution du défi d'équipe avant 18:00 Europe/Paris, même depuis l'executor.
  const assignments = isTowerTeamDailyDue(current)
    ? await assignDailyTowerTeamChallenges(deadline)
    : { checked: 0, failed: 0, complete: true };
  summary.failed += assignments.failed;
  if (!assignments.complete && !assignments.failed) summary.failed++;
  const candidates = await prisma.$transaction(async tx => {
    const community = await tx.community.findFirst({
      where: { discordGuildId: guildId, status: "ACTIVE", towerChallengesEnabled: true }, select: { id: true },
    });
    if (!community) return [];
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [community.id], includesDefault: false });
    return scopedDb.$queryRaw<{ id: string; userId: string; communityId: string }[]>`
      SELECT a.id, COALESCE(team_member."userId", a."userId") AS "userId", a."communityId" FROM "TowerChallengeAttempt" a
      LEFT JOIN "Membership" m ON m."communityId" = a."communityId" AND m."userId" = a."userId" AND m.status = 'ACTIVE'
      LEFT JOIN LATERAL (
        SELECT p."userId" FROM "TowerChallengeAttemptParticipant" p
        JOIN "Membership" pm ON pm."communityId" = p."communityId" AND pm."userId" = p."userId" AND pm.status = 'ACTIVE'
        WHERE p."attemptId" = a.id AND p."communityId" = a."communityId"
        ORDER BY p."userId" LIMIT 1
      ) team_member ON a."teamId" IS NOT NULL
      LEFT JOIN "TowerChallengeVote" v ON v."attemptId" = a.id AND v."communityId" = a."communityId"
        AND v."userId" <> a."userId" AND v."createdAt" >= a."submittedAt"
        AND v."createdAt" < a."submittedAt" + interval '24 hours' * (CASE WHEN a."voteExtendedAt" IS NULL THEN 1 ELSE 2 END)
        AND NOT EXISTS (SELECT 1 FROM "TowerChallengeAttemptParticipant" p WHERE p."attemptId" = a.id AND p."communityId" = a."communityId" AND p."userId" = v."userId")
      WHERE a."communityId" = ${community.id} AND a.status = 'SUBMITTED'
        AND (
          a."submittedAt" + interval '24 hours' * (CASE WHEN a."voteExtendedAt" IS NULL THEN 1 ELSE 2 END) <= ${current.toISOString()}::timestamp
          OR (${isEarlyVoteCloseEnabled()}::boolean AND a."voteExtendedAt" IS NULL AND a."submittedAt" + interval '1 hour' <= ${current.toISOString()}::timestamp)
        )
        AND ((a."teamId" IS NULL AND m.status = 'ACTIVE') OR (a."teamId" IS NOT NULL AND team_member."userId" IS NOT NULL))
      GROUP BY a.id, a."userId", a."communityId", a."teamId", a."submittedAt", team_member."userId"
      HAVING (
        a."submittedAt" + interval '24 hours' * (CASE WHEN a."voteExtendedAt" IS NULL THEN 1 ELSE 2 END) <= ${current.toISOString()}::timestamp
        OR (a."voteExtendedAt" IS NULL AND COUNT(v.id) FILTER (WHERE v.approve) >= ${TOWER_CHALLENGE_VOTE_QUORUM} AND COUNT(v.id) FILTER (WHERE NOT v.approve) = 0)
      ) AND (COUNT(v.id) < 3 OR (
        COUNT(v.id) FILTER (WHERE v.approve) = COUNT(v.id) FILTER (WHERE NOT v.approve)
        OR COUNT(v.id) FILTER (WHERE NOT v.approve) * 2 > COUNT(v.id)
        OR a."teamId" IS NOT NULL
        OR (
          COUNT(v.id) FILTER (WHERE v.approve) * 2 > COUNT(v.id)
          AND (
            SELECT COUNT(*) FROM (
              SELECT r."rewardedAt" AS earned_at FROM "TowerChallengeAttempt" r
              WHERE r."communityId" = a."communityId" AND r."userId" = a."userId" AND r."teamId" IS NULL AND r."rewardedAt" IS NOT NULL
              UNION ALL
              SELECT p."rewardedAt" AS earned_at FROM "TowerChallengeAttemptParticipant" p
              WHERE p."communityId" = a."communityId" AND p."userId" = a."userId" AND p."rewardedAt" IS NOT NULL
            ) earned
            WHERE earned.earned_at <= ${current.toISOString()}::timestamp
              AND (earned.earned_at AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris')::date
                = (${current.toISOString()}::timestamptz AT TIME ZONE 'Europe/Paris')::date
          ) < 2
        )
      ))
      ORDER BY a."submittedAt", a.id LIMIT 25
    `;
  }, { timeout: 5000, maxWait: 1000 });
  for (const candidate of candidates) {
    if (Date.now() >= deadline.getTime()) break;
    try {
      await settleTowerChallenge({ communityId: candidate.communityId, userId: candidate.userId, attemptId: candidate.id });
      summary.processed++;
    } catch (error) {
      summary.failed++;
      logger.error("tower:cloture", error, { attemptId: candidate.id, communityId: candidate.communityId });
    }
  }
  if (Date.now() < deadline.getTime()) {
    try {
      const aging = await prisma.$transaction(async tx => {
        const community = await tx.community.findFirst({
          where: { discordGuildId: guildId, status: "ACTIVE", towerChallengesEnabled: true }, select: { id: true },
        });
        if (!community) return { reported: 0, archived: 0, announcementsQueued: 0 };
        const scopedDb = scopedTransactionPrisma(tx, { communityIds: [community.id], includesDefault: false });
        const aged = await reportAndArchiveUnquorateProofs(scopedDb, community.id, current);
        const announcementsQueued = await requeueTowerRejectionNotices(scopedDb, community.id, deadline);
        return { ...aged, announcementsQueued };
      }, { timeout: 5000, maxWait: 1000 });
      summary.reported += aging.reported;
      summary.archived += aging.archived;
      summary.announcementsQueued += aging.announcementsQueued;
    } catch (error) {
      summary.failed++;
      logger.error("tower:signalement-preuves", error, { guildId });
    }
  }
  if (Date.now() < deadline.getTime()) {
    const pending = await prisma.$transaction(async tx => {
      const community = await tx.community.findFirst({
        where: { discordGuildId: guildId, status: "ACTIVE", towerChallengesEnabled: true, communityTeamsEnabled: true }, select: { id: true },
      });
      if (!community) return [];
      const scopedDb = scopedTransactionPrisma(tx, { communityIds: [community.id], includesDefault: false });
      return scopedDb.towerChallengeAttemptParticipant.findMany({
        where: {
          communityId: community.id, rewardedAt: null,
          attempt: { status: "APPROVED", teamId: { not: null } },
          user: { memberships: { some: { communityId: community.id, status: "ACTIVE" } } },
        },
        orderBy: [{ joinedAt: "asc" }, { userId: "asc" }], take: 25,
        select: { communityId: true, attemptId: true, userId: true },
      });
    }, { timeout: 5000, maxWait: 1000 });
    for (const participant of pending) {
      if (Date.now() >= deadline.getTime()) break;
      try {
        const result = await withTower({ communityId: participant.communityId, userId: participant.userId }, scopedDb =>
          awardTeamParticipant(scopedDb, participant, now()));
        if (result === true) summary.processed++;
      } catch (error) {
        summary.failed++;
        logger.error("tower:récompense-équipe", error, { attemptId: participant.attemptId, userId: participant.userId });
      }
    }
  }
  return summary;
}


const towerGuildId = z.string().regex(/^[0-9]{16,20}$/);
const towerDefinitionId = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const assignSoloSchema = z.object({
  guildId: towerGuildId, definitionId: towerDefinitionId, memberId: id, adminUserId: id,
  requestKey: z.string().regex(/^[a-zA-Z0-9_-]{16,100}$/),
});
// `requiredSteamAppId` (B06/C078, 30/11/2026) : jeu exigé, désigné par l'appid Steam d'un jeu DÉJÀ présent dans le catalogue
// GameNight (table Game, globale) ; il devient `gameId` : le défi n'est proposé qu'aux joueurs qui possèdent ce jeu, et un joueur
// qui ne le possède plus peut le remplacer une fois (TOWER_CHALLENGE_REPLACEMENT_ENABLED).
const soloDefinitionInput = z.object({ guildId: towerGuildId, requiredSteamAppId: z.number().int().min(1).max(2_000_000_000).optional() })
  .merge(towerChallengeDefinitionContentSchema).merge(towerChallengeMeasureSchema)
  .refine(isCoherentMeasure, { message: "Mesure Steam incomplète ou incohérente" });

export async function addSoloTowerChallengeDefinition(input: unknown) {
  const parsed = soloDefinitionInput.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { guildId, title, instructions, rewardFloors, measureKind, measureAppId, measureTarget, measureAchievement, requiredSteamAppId } = parsed.data;
  return prisma.$transaction(async tx => {
    const community = await tx.community.findFirst({
      where: { discordGuildId: guildId, status: "ACTIVE" }, select: { id: true },
    });
    if (!community) return { status: "UNAVAILABLE" } as const;
    await tx.$queryRaw`SELECT id FROM "Community" WHERE id = ${community.id} FOR UPDATE`;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [community.id], includesDefault: false });
    const duplicate = await scopedDb.towerChallengeDefinition.findFirst({
      where: { communityId: community.id, mode: "SOLO", active: true, title: { equals: title, mode: "insensitive" } },
      select: { id: true },
    });
    if (duplicate) return { status: "DUPLICATE" } as const;
    const game = requiredSteamAppId === undefined ? null : await tx.game.findFirst({
      where: { steamAppId: requiredSteamAppId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true },
    });
    if (requiredSteamAppId !== undefined && !game) return { status: "GAME_NOT_FOUND" } as const;
    const definition = await scopedDb.towerChallengeDefinition.create({
      data: { communityId: community.id, mode: "SOLO", title, instructions, rewardFloors, active: true,
        ...(game ? { gameId: game.id } : {}),
        ...(measureKind ? { measureKind, measureAppId, measureTarget, measureAchievement: measureAchievement ?? null } : {}) },
      select: { id: true },
    });
    return { status: "CREATED", id: definition.id, gameName: game?.name ?? null } as const;
  });
}

/**
 * `/tower-admin attribuer` : attribue un défi SOLO précis du catalogue à un membre, sans tirage ni filtre de
 * possession/plateforme. L'option `membre` reçue de Discord est un snowflake : il est résolu en `User.id` avant
 * l'appartenance, la progression et la tentative. Mêmes échéances qu'une attribution normale (48 h), journalisée.
 * Refusé si le membre a déjà une tentative solo en cours non expirée ; le rejeu de la même interaction (requestKey)
 * ne crée pas de doublon.
 */
export async function assignSoloTowerChallengeDefinition(input: unknown) {
  const parsed = assignSoloSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  if (process.env.TOWER_CHALLENGES_ENABLED !== "true") return { status: "DISABLED" } as const;
  const { guildId, definitionId, memberId, adminUserId, requestKey } = parsed.data;
  return prisma.$transaction(async tx => {
    const community = await tx.community.findFirst({
      where: { discordGuildId: guildId, status: "ACTIVE" }, select: { id: true },
    });
    if (!community) return { status: "UNAVAILABLE" } as const;
    const communityId = community.id;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const definition = await scopedDb.towerChallengeDefinition.findFirst({
      where: { id: definitionId, communityId, mode: "SOLO" },
      select: { id: true, title: true, instructions: true, rewardFloors: true, active: true,
        measureKind: true, measureAppId: true, measureTarget: true, measureAchievement: true },
    });
    if (!definition) return { status: "NOT_FOUND" } as const;
    if (!definition.active) return { status: "ALREADY_INACTIVE" } as const;
    // L'option Discord « membre » est un snowflake : `User.id` est interne et
    // peut différer. On résout d'abord l'utilisateur, puis on n'utilise plus
    // que son identifiant interne pour l'appartenance et la tentative.
    const user = await tx.user.findUnique({
      where: { discordId: memberId }, select: { id: true },
    });
    if (!user) return { status: "MEMBER_NOT_FOUND" } as const;
    const member = await scopedDb.membership.findFirst({
      where: { communityId, userId: user.id, status: "ACTIVE" }, select: { userId: true },
    });
    if (!member) return { status: "MEMBER_NOT_FOUND" } as const;
    const memberUserId = member.userId;
    // Même correction pour l'auteur du journal : Discord fournit son snowflake.
    const admin = await tx.user.findUnique({
      where: { discordId: adminUserId }, select: { id: true },
    });
    await scopedDb.towerChallengeProgress.createMany({ data: [{ communityId, userId: memberUserId }], skipDuplicates: true });
    await scopedDb.$queryRaw`
      SELECT "userId" FROM "TowerChallengeProgress"
      WHERE "communityId" = ${communityId} AND "userId" = ${memberUserId} FOR UPDATE
    `;
    const replay = await scopedDb.towerChallengeAttempt.findUnique({
      where: { communityId_userId_requestKey: { communityId, userId: memberUserId, requestKey } },
      select: { id: true, title: true, expiresAt: true },
    });
    if (replay) return { status: "ASSIGNED", attemptId: replay.id, replayed: true,
      title: replay.title, expiresAt: replay.expiresAt.getTime() } as const;
    const busy = await scopedDb.towerChallengeAttempt.findFirst({
      where: { communityId, userId: memberUserId, teamId: null, status: "ASSIGNED", expiresAt: { gt: now() } },
      select: { id: true, title: true },
    });
    if (busy) return { status: "MEMBER_BUSY", attemptId: busy.id, title: busy.title } as const;
    const assignedAt = now();
    const attempt = await scopedDb.towerChallengeAttempt.create({
      data: { communityId, userId: memberUserId, requestKey, definitionId: definition.id, title: definition.title,
        instructions: definition.instructions, rewardFloors: definition.rewardFloors, assignedAt,
        expiresAt: new Date(assignedAt.getTime() + 48 * 3600000),
        ...(definition.measureKind ? { measureKind: definition.measureKind, measureAppId: definition.measureAppId,
          measureTarget: definition.measureTarget, measureAchievement: definition.measureAchievement, measureStatus: "WATCHING" } : {}) },
      select: { id: true },
    });
    await recordSensitiveOperation({
      actorId: admin?.id ?? adminUserId, action: "tower.admin_assign", communityId, target: memberUserId, outcome: "ok",
    });
    return { status: "ASSIGNED", attemptId: attempt.id, replayed: false, title: definition.title,
      expiresAt: assignedAt.getTime() + 48 * 3600000 } as const;
  });
}

const retireSoloSchema = z.object({ guildId: towerGuildId, memberId: id, adminUserId: id });

/**
 * `/tower-admin retirer-defi` : clôture le défi SOLO en cours (attribué, non expiré) d'UN joueur de la communauté du serveur.
 * Même mécanisme de clôture que les rejets : statut REJECTED + `rejectedAt`, plus `archivedAt` pour qu'aucune annonce, contestation
 * ni pénalité ne suive (aucune ligne supprimée, aucun étage, aucune notification). Le délai habituel entre deux tirages solo
 * (`lastSoloClaimAt`) n'est pas modifié. Un défi d'ÉQUIPE n'est jamais touché (il engage d'autres joueurs) ; un défi déjà soumis au
 * vote non plus. Rejouable : sans défi en cours, aucune écriture ni journal. Journalisé (`tower.admin_retire`), codes courts seulement.
 */
export async function retireSoloTowerChallenge(input: unknown) {
  const parsed = retireSoloSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { guildId, memberId, adminUserId } = parsed.data;
  return prisma.$transaction(async tx => {
    const community = await tx.community.findFirst({ where: { discordGuildId: guildId, status: "ACTIVE" }, select: { id: true } });
    if (!community) return { status: "UNAVAILABLE" } as const;
    const communityId = community.id;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const user = await tx.user.findUnique({ where: { discordId: memberId }, select: { id: true } });
    if (!user) return { status: "MEMBER_NOT_FOUND" } as const;
    const current = now();
    await scopedDb.$queryRaw`
      SELECT id FROM "TowerChallengeAttempt"
      WHERE "communityId" = ${communityId} AND "userId" = ${user.id} AND "teamId" IS NULL AND status IN ('ASSIGNED', 'SUBMITTED') FOR UPDATE
    `;
    const active = await scopedDb.towerChallengeAttempt.findFirst({
      where: { communityId, userId: user.id, teamId: null, archivedAt: null,
        OR: [{ status: "SUBMITTED" }, { status: "ASSIGNED", expiresAt: { gt: current } }] },
      orderBy: { assignedAt: "desc" }, select: { id: true, status: true },
    });
    if (!active) return { status: "NO_ACTIVE" } as const;
    if (active.status === "SUBMITTED") return { status: "SUBMITTED" } as const;
    const changed = await scopedDb.towerChallengeAttempt.updateMany({
      where: { id: active.id, communityId, userId: user.id, teamId: null, status: "ASSIGNED" },
      data: { status: "REJECTED", rejectedAt: current, archivedAt: current },
    });
    if (!changed.count) return { status: "NO_ACTIVE" } as const;
    const admin = await tx.user.findUnique({ where: { discordId: adminUserId }, select: { id: true } });
    await recordSensitiveOperation({
      actorId: admin?.id ?? adminUserId, action: "tower.admin_retire", communityId, target: user.id, outcome: "ok",
    });
    return { status: "RETIRED" } as const;
  });
}

/**
 * `/tower-admin retirer-defi equipe:true` : clôture le défi d'ÉQUIPE en cours (attribué, non expiré) de l'équipe ACTIVE du joueur
 * désigné, dans la communauté du serveur. Même sémantique que le retrait solo : REJECTED + `rejectedAt` + `archivedAt`, aucune ligne
 * supprimée, aucun étage, aucune victoire, aucune annonce ; les participants sont libérés (le départ d'équipe n'est plus bloqué par ce
 * défi). Un défi déjà soumis au vote n'est jamais retiré. Rejouable : sans défi en cours, aucune écriture ni journal. Journalisé avec
 * l'action existante `tower.admin_retire` (cible = équipe, jamais de texte saisi).
 */
export async function retireTeamTowerChallenge(input: unknown) {
  const parsed = retireSoloSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { guildId, memberId, adminUserId } = parsed.data;
  return prisma.$transaction(async tx => {
    const community = await tx.community.findFirst({ where: { discordGuildId: guildId, status: "ACTIVE" }, select: { id: true } });
    if (!community) return { status: "UNAVAILABLE" } as const;
    const communityId = community.id;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const user = await tx.user.findUnique({ where: { discordId: memberId }, select: { id: true } });
    if (!user) return { status: "MEMBER_NOT_FOUND" } as const;
    const membership = await scopedDb.communityTeamMember.findFirst({
      where: { userId: user.id, communityId, user: { memberships: { some: { communityId, status: "ACTIVE" } } } },
      select: { teamId: true },
    });
    if (!membership) return { status: "NO_TEAM" } as const;
    const teamId = membership.teamId;
    const current = now();
    await scopedDb.$queryRaw`
      SELECT id FROM "TowerChallengeAttempt"
      WHERE "communityId" = ${communityId} AND "teamId" = ${teamId} AND status IN ('ASSIGNED', 'SUBMITTED') FOR UPDATE
    `;
    const live = await scopedDb.towerChallengeAttempt.findMany({
      where: { communityId, teamId, archivedAt: null, OR: [{ status: "SUBMITTED" }, { status: "ASSIGNED", expiresAt: { gt: current } }] },
      select: { id: true, status: true },
    });
    if (!live.length) return { status: "NO_ACTIVE_TEAM" } as const;
    if (live.some(attempt => attempt.status === "SUBMITTED")) return { status: "SUBMITTED" } as const;
    const changed = await scopedDb.towerChallengeAttempt.updateMany({
      where: { id: { in: live.map(attempt => attempt.id) }, communityId, teamId, status: "ASSIGNED" },
      data: { status: "REJECTED", rejectedAt: current, archivedAt: current },
    });
    if (!changed.count) return { status: "NO_ACTIVE_TEAM" } as const;
    const admin = await tx.user.findUnique({ where: { discordId: adminUserId }, select: { id: true } });
    await recordSensitiveOperation({
      actorId: admin?.id ?? adminUserId, action: "tower.admin_retire", communityId, target: teamId, outcome: "ok",
    });
    return { status: "RETIRED_TEAM" } as const;
  });
}

export async function listSoloTowerChallengeDefinitions(input: unknown) {
  const parsed = z.object({ guildId: towerGuildId, page: z.number().int().min(1).max(10000).optional() }).safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const page = parsed.data.page ?? 1;
  return prisma.$transaction(async tx => {
    const community = await tx.community.findFirst({
      where: { discordGuildId: parsed.data.guildId, status: "ACTIVE" }, select: { id: true },
    });
    if (!community) return { status: "UNAVAILABLE" } as const;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [community.id], includesDefault: false });
    const where = { communityId: community.id, mode: "SOLO" as const };
    const [definitions, total] = await Promise.all([
      scopedDb.towerChallengeDefinition.findMany({
        where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 12, take: 12,
        select: { id: true, title: true, rewardFloors: true, active: true },
      }),
      scopedDb.towerChallengeDefinition.count({ where }),
    ]);
    return { status: "LISTED", definitions, page, total } as const;
  });
}

export async function deactivateSoloTowerChallengeDefinition(input: unknown) {
  const parsed = z.object({ guildId: towerGuildId, definitionId: towerDefinitionId }).safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  return prisma.$transaction(async tx => {
    const community = await tx.community.findFirst({
      where: { discordGuildId: parsed.data.guildId, status: "ACTIVE" }, select: { id: true },
    });
    if (!community) return { status: "UNAVAILABLE" } as const;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [community.id], includesDefault: false });
    const definition = await scopedDb.towerChallengeDefinition.findFirst({
      where: { id: parsed.data.definitionId, communityId: community.id, mode: "SOLO" },
      select: { id: true, active: true },
    });
    if (!definition) return { status: "NOT_FOUND" } as const;
    if (!definition.active) return { status: "ALREADY_INACTIVE" } as const;
    await scopedDb.towerChallengeDefinition.update({
      where: { id: definition.id }, data: { active: false },
    });
    return { status: "DEACTIVATED" } as const;
  });
}

export async function importSoloTowerChallengeStarterPack(input: unknown) {
  const parsed = z.object({ guildId: towerGuildId }).safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  return prisma.$transaction(async tx => {
    const community = await tx.community.findFirst({
      where: { discordGuildId: parsed.data.guildId, status: "ACTIVE" }, select: { id: true },
    });
    if (!community) return { status: "UNAVAILABLE" } as const;
    await tx.$queryRaw`SELECT id FROM "Community" WHERE id = ${community.id} FOR UPDATE`;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [community.id], includesDefault: false });
    const existing = await scopedDb.towerChallengeDefinition.findMany({
      where: { communityId: community.id, mode: "SOLO" }, select: { title: true },
    });
    const titles = new Set(existing.map(definition => definition.title.toLowerCase()));
    const missing = TOWER_SOLO_IMPORT_PACK.filter(challenge => !titles.has(challenge.title.toLowerCase()));
    if (missing.length) await scopedDb.towerChallengeDefinition.createMany({
      data: missing.map(challenge => ({ ...towerImportDefinitionData(challenge), communityId: community.id, mode: "SOLO" as const, active: true })),
    });
    return { status: "IMPORTED", added: missing.length, alreadyPresent: TOWER_SOLO_IMPORT_PACK.length - missing.length } as const;
  });
}

export async function importTeamTowerChallengeStarterPack(input: unknown) {
  const parsed = z.object({ guildId: towerGuildId }).safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  return prisma.$transaction(async tx => {
    const community = await tx.community.findFirst({
      where: { discordGuildId: parsed.data.guildId, status: "ACTIVE", communityTeamsEnabled: true }, select: { id: true },
    });
    if (!community) return { status: "UNAVAILABLE" } as const;
    await tx.$queryRaw`SELECT id FROM "Community" WHERE id = ${community.id} FOR UPDATE`;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [community.id], includesDefault: false });
    const existing = await scopedDb.towerChallengeDefinition.findMany({
      where: { communityId: community.id, mode: "TEAM" }, select: { title: true },
    });
    const titles = new Set(existing.map(definition => definition.title.toLowerCase()));
    const missing = TOWER_TEAM_IMPORT_PACK.filter(challenge => !titles.has(challenge.title.toLowerCase()));
    if (missing.length) await scopedDb.towerChallengeDefinition.createMany({
      data: missing.map(challenge => ({ ...towerImportDefinitionData(challenge), communityId: community.id, mode: "TEAM" as const, active: true })),
    });
    return { status: "IMPORTED", added: missing.length, alreadyPresent: TOWER_TEAM_IMPORT_PACK.length - missing.length } as const;
  });
}


export async function getTowerSeasonLeaderboard(input: unknown) {
  const parsed = actorSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const actor = parsed.data;
  const season = getTowerSchoolSeason(now());
  return withTower(actor, async scopedDb => {
    const totals = await towerSeasonTotals(scopedDb, actor.communityId, season);
    const users = await scopedDb.user.findMany({
      where: { id: { in: totals.map(row => row.userId) } },
      select: { id: true, discordId: true },
    });
    const discordIds = new Map(users.map(user => [user.id, user.discordId]));
    return {
      status: "LEADERBOARD",
      season,
      entries: totals.flatMap(row => {
        const discordId = discordIds.get(row.userId);
        return discordId ? [{ discordId, rewardFloors: row.rewardFloors }] : [];
      }),
    } as const;
  });
}

async function towerSeasonTotals(scopedDb: Prisma.TransactionClient, communityId: string, season: { startAt: Date; endAt: Date }) {
  const rows = await scopedDb.$queryRaw<{ userId: string; rewardFloors: bigint; difficultWins: bigint; reachedAt: Date }[]>`
    WITH earned AS (
      SELECT a."userId", a."rewardFloors", a."rewardedAt" AS "earnedAt"
      FROM "TowerChallengeAttempt" a
      WHERE a."communityId" = ${communityId} AND a."teamId" IS NULL AND a.status = 'APPROVED'
        AND a."rewardedAt" >= ${season.startAt} AND a."rewardedAt" < ${season.endAt}
      UNION ALL
      SELECT p."userId", a."rewardFloors", p."rewardedAt" AS "earnedAt"
      FROM "TowerChallengeAttemptParticipant" p
      JOIN "TowerChallengeAttempt" a ON a.id = p."attemptId" AND a."communityId" = p."communityId"
      WHERE p."communityId" = ${communityId} AND a.status = 'APPROVED'
        AND p."rewardedAt" >= ${season.startAt} AND p."rewardedAt" < ${season.endAt}
    )
    SELECT e."userId", SUM(e."rewardFloors")::bigint AS "rewardFloors",
      /* Le catalogue n’a pas de colonne difficulty : le barème validé 1/2/3 est la source de vérité\n       (1=facile, 2=moyen, 3=difficile). L’attempt conserve rewardFloors en snapshot. */\n      COUNT(*) FILTER (WHERE e."rewardFloors" = 3)::bigint AS "difficultWins",
      MAX(e."earnedAt") AS "reachedAt"
    FROM earned e
    JOIN "Membership" m ON m."userId" = e."userId" AND m."communityId" = ${communityId} AND m.status = 'ACTIVE'
    GROUP BY e."userId"
    ORDER BY "rewardFloors" DESC, "difficultWins" DESC, "reachedAt" ASC, e."userId" ASC
    LIMIT 10
  `;
  return rows.map(row => ({
    userId: row.userId, rewardFloors: Number(row.rewardFloors),
    difficultWins: Number(row.difficultWins), reachedAt: row.reachedAt,
  }));
}


const seasonBallotSchema = actorSchema.extend({ voteId: id, candidateUserId: id });

export async function getTowerSeasonVote(input: unknown) {
  const parsed = actorSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const actor = parsed.data;
  const currentSeason = getTowerSchoolSeason(now());
  const season = currentSeason.active
    ? { ...getTowerSchoolSeason(new Date(currentSeason.startAt.getTime() - 1)), active: false }
    : currentSeason;
  return withTower(actor, async scopedDb => {
    const totals = await towerSeasonTotals(scopedDb, actor.communityId, season);
    if (totals.length < 2) return { status: "NO_FINALISTS", season } as const;
    const openedAt = now();
    const closesAt = new Date(openedAt.getTime() + 48 * 3600000);
    await scopedDb.towerSeasonVote.createMany({
      data: [{
        communityId: actor.communityId, seasonName: season.name, seasonStartAt: season.startAt,
        seasonEndAt: season.endAt, opensAt: openedAt, closesAt,
        candidateUserIds: totals.map(row => row.userId),
      }],
      skipDuplicates: true,
    });
    const vote = await scopedDb.towerSeasonVote.findUniqueOrThrow({
      where: { communityId_seasonStartAt: { communityId: actor.communityId, seasonStartAt: season.startAt } },
    });
    const [users, ballots, mine] = await Promise.all([
      scopedDb.user.findMany({ where: { id: { in: vote.candidateUserIds } }, select: { id: true, discordId: true, discordName: true } }),
      now() >= vote.closesAt
        ? scopedDb.towerSeasonVoteBallot.groupBy({ by: ["candidateUserId"], where: { communityId: actor.communityId, voteId: vote.id }, _count: { _all: true } })
        : Promise.resolve([]),
      scopedDb.towerSeasonVoteBallot.findUnique({ where: { voteId_voterUserId: { voteId: vote.id, voterUserId: actor.userId } }, select: { candidateUserId: true } }),
    ]);
    const userById = new Map(users.map(user => [user.id, user]));
    const floorsById = new Map(totals.map(row => [row.userId, row.rewardFloors]));
    const votesByCandidate = new Map(ballots.map(row => [row.candidateUserId, row._count._all]));
    const candidates = vote.candidateUserIds.flatMap(userId => {
      const user = userById.get(userId);
      return user?.discordId ? [{
        userId, discordId: user.discordId, displayName: user.discordName,
        rewardFloors: floorsById.get(userId) ?? 0, votes: votesByCandidate.get(userId) ?? 0,
      }] : [];
    });
    return {
      status: now() < vote.closesAt ? "VOTE_OPEN" : "VOTE_CLOSED",
      voteId: vote.id, season, closesAt: vote.closesAt, candidates,
      myCandidateUserId: mine?.candidateUserId ?? null,
    } as const;
  });
}

export async function castTowerSeasonVote(input: unknown) {
  const parsed = seasonBallotSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  const { communityId, userId, voteId, candidateUserId } = parsed.data;
  return withTower({ communityId, userId }, async scopedDb => {
    const vote = await scopedDb.towerSeasonVote.findFirst({ where: { id: voteId, communityId } });
    if (!vote) return { status: "UNAVAILABLE" } as const;
    const current = now();
    if (current < vote.opensAt) return { status: "SEASON_VOTE_NOT_OPEN" } as const;
    if (current >= vote.closesAt) return { status: "SEASON_VOTE_CLOSED" } as const;
    if (!vote.candidateUserIds.includes(candidateUserId)) return { status: "INVALID" } as const;
    if (candidateUserId === userId) return { status: "SEASON_VOTE_SELF" } as const;
    const ballot = await scopedDb.towerSeasonVoteBallot.createMany({
      data: [{ communityId, voteId, voterUserId: userId, candidateUserId }], skipDuplicates: true,
    });
    return { status: ballot.count ? "SEASON_VOTE_SAVED" : "SEASON_VOTE_ALREADY_CAST" } as const;
  });
}
