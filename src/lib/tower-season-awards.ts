import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { getLastCompletedTowerSeason } from "@/lib/tower-season-podium-rules";
import { readTowerSeasonPodiumRows } from "@/lib/tower-season-podium";
import { groupCoWinners } from "@/lib/tower-standings";
import {
  activeTowerAwards, buildTowerSeasonAwards, isRewardableTowerSeason, isTowerSeasonAwardsEnabled, shouldDelayTowerAwards,
  towerAwardExpiry, towerAwardPresentation, towerSeasonBadge, TOWER_AWARD_PLACES, TOWER_FIRST_AWARDED_SEASON_START,
} from "@/lib/tower-season-awards-rules";

const COMMUNITIES_PER_RUN = 100;
const id = z.string().min(1).max(191);

function enabled(): boolean {
  return process.env.TOWER_CHALLENGES_ENABLED === "true" && isTowerSeasonAwardsEnabled();
}

export type TowerSeasonAwardsSummary = { communities: number; awarded: number; delayed: number; failed: number };

/**
 * Attribution AUTOMATIQUE des titres et cadres saisonniers aux premiers du palmarès de la dernière saison
 * terminée (cron existant `notification-executor`, après la clôture des défis). Purement cosmétique : aucun XP,
 * aucun droit, aucune notification Discord. Idempotente : une ligne par joueur et par saison (unicité en base,
 * `skipDuplicates`), donc rejouable sans doublon ; une attribution existante n'est jamais retirée ni modifiée.
 * Durée du titre et du cadre : jusqu'à la fin de la saison suivante ; la ligne, elle, est gardée à vie (badge et
 * Hall of Fame) avec le classement figé à l'attribution (étages, défis difficiles, heure d'arrivée).
 * Une contestation ouverte sur la saison retarde la communauté (Q7), 7 jours au plus après la fin de la saison.
 * Garde de lancement (décision du 28/11/2026) : aucune saison antérieure à S1 · 2026-2027 n'est récompensée.
 */
export async function awardTowerSeasonTitles(current = new Date(), deadline?: Date): Promise<TowerSeasonAwardsSummary> {
  const summary = { communities: 0, awarded: 0, delayed: 0, failed: 0 };
  if (!enabled() || !Number.isFinite(current.getTime())) return summary;
  const season = getLastCompletedTowerSeason(current);
  if (!isRewardableTowerSeason(season)) return summary;
  const expiresAt = towerAwardExpiry(season);
  if (expiresAt.getTime() <= current.getTime()) return summary;
  const communities = await prisma.community.findMany({
    where: { status: "ACTIVE", towerChallengesEnabled: true }, orderBy: { id: "asc" }, take: COMMUNITIES_PER_RUN, select: { id: true },
  });
  for (const community of communities) {
    if (deadline && Date.now() >= deadline.getTime()) break;
    summary.communities++;
    try {
      const result = await prisma.$transaction(async tx => {
        const [still] = await tx.$queryRaw<{ ok: boolean }[]>`
          SELECT true AS ok FROM "Community" WHERE id = ${community.id} AND status = 'ACTIVE' AND "towerChallengesEnabled" = true FOR SHARE
        `;
        if (!still) return { delayed: false, created: 0 };
        const scopedDb = scopedTransactionPrisma(tx, { communityIds: [community.id], includesDefault: false });
        // Podium FIGÉ : une saison déjà attribuée dans cette communauté ne reçoit plus de nouveau lauréat, même si le
        // classement change ensuite (départ d'un lauréat, crédit tardif) : le Hall of Fame garde l'état de l'attribution.
        const alreadyAwarded = await scopedDb.towerSeasonAward.count({ where: { communityId: community.id, seasonStartAt: season.startAt } });
        if (alreadyAwarded > 0) return { delayed: false, created: 0 };
        const [open] = await scopedDb.$queryRaw<{ total: bigint }[]>`
          SELECT COUNT(*)::bigint AS total FROM "TowerChallengeAppeal" ap
          JOIN "TowerChallengeAttempt" a ON a.id = ap."attemptId" AND a."communityId" = ap."communityId"
          WHERE ap."communityId" = ${community.id} AND ap.status = 'OPEN'
            AND a."assignedAt" >= ${season.startAt} AND a."assignedAt" < ${season.endAt}
        `;
        if (shouldDelayTowerAwards({ openAppealsInSeason: Number(open?.total ?? 0), seasonEndAt: season.endAt, current })) {
          return { delayed: true, created: 0 };
        }
        const rows = await readTowerSeasonPodiumRows(scopedDb, community.id, season);
        const groups = groupCoWinners(rows.map(row => ({
          userId: row.userId, floors: row.rewardFloors, hardWins: Number(row.difficultWins), reachedAt: row.reachedAt,
        })));
        const drafts = buildTowerSeasonAwards(groups);
        if (!drafts.length) return { delayed: false, created: 0 };
        const snapshot = new Map(rows.map(row => [row.userId, row]));
        const created = await scopedDb.towerSeasonAward.createMany({
          data: drafts.map(draft => {
            const row = snapshot.get(draft.userId);
            return {
              communityId: community.id, userId: draft.userId, seasonStartAt: season.startAt, seasonName: season.name,
              place: draft.place, awardedAt: current, expiresAt,
              floors: row ? Number(row.rewardFloors) : null,
              difficultWins: row ? Number(row.difficultWins) : null,
              reachedAt: row?.reachedAt ?? null,
            };
          }),
          skipDuplicates: true,
        });
        return { delayed: false, created: created.count };
      }, { timeout: 15000, maxWait: 2000 });
      summary.awarded += result.created;
      if (result.delayed) summary.delayed++;
    } catch (error) {
      summary.failed++;
      logger.error("tower:distinctions-saison", error, { communityId: community.id });
    }
  }
  return summary;
}

export type TowerSeasonHonours = {
  /** Titres et cadres encore valables (jusqu'à la fin de la saison suivante), la plus haute place d'abord. */
  active: { place: number; seasonName: string; expiresAt: Date; title: string; frameColorName: string; frameHex: string }[];
  /** Badges de saison, à vie, du plus récent au plus ancien. */
  badges: { place: number; seasonName: string; seasonStartAt: Date; emoji: string; label: string }[];
};

const NO_HONOURS: TowerSeasonHonours = { active: [], badges: [] };

/** Distinctions saisonnières encore valables d'un membre, avec leur présentation (titre et cadre). */
export async function getTowerSeasonAwardsForProfile(viewerId: string, memberId: string, current = new Date()) {
  return (await getTowerSeasonHonoursForProfile(viewerId, memberId, current)).active;
}

/**
 * Titres et cadres valables ET badges à vie d'un membre, lus dans la communauté active du lecteur ; les deux doivent
 * y être membres actifs (son propre profil : lecteur = membre). Rien tant que le drapeau est éteint.
 */
export async function getTowerSeasonHonoursForProfile(viewerId: string, memberId: string, current = new Date()): Promise<TowerSeasonHonours> {
  if (!enabled()) return NO_HONOURS;
  const viewer = id.safeParse(viewerId);
  const member = id.safeParse(memberId);
  if (!viewer.success || !member.success) return NO_HONOURS;
  const communityId = await resolveActiveCommunityId(viewerId);
  if (!communityId) return NO_HONOURS;
  return prisma.$transaction(async tx => {
    const access = await tx.$queryRaw<{ userId: string }[]>`
      SELECT m."userId" FROM "Membership" m JOIN "Community" c ON c.id = m."communityId"
      WHERE m."communityId" = ${communityId} AND m."userId" IN (${viewerId}, ${memberId})
        AND m.status = 'ACTIVE' AND c.status = 'ACTIVE' AND c."towerChallengesEnabled" = true
      FOR SHARE OF m, c
    `;
    const allowed = new Set(access.map(row => row.userId));
    if (!allowed.has(viewerId) || !allowed.has(memberId)) return NO_HONOURS;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const awards = await scopedDb.towerSeasonAward.findMany({
      where: {
        communityId, userId: memberId, place: { gte: 1, lte: TOWER_AWARD_PLACES },
        seasonStartAt: { gte: TOWER_FIRST_AWARDED_SEASON_START },
      },
      orderBy: [{ seasonStartAt: "desc" }, { place: "asc" }],
      select: { place: true, seasonName: true, seasonStartAt: true, expiresAt: true },
    });
    return {
      active: activeTowerAwards(awards, current).map(award => ({
        place: award.place, seasonName: award.seasonName, expiresAt: award.expiresAt, ...towerAwardPresentation(award.place, award.seasonName),
      })),
      badges: awards.map(award => ({
        place: award.place, seasonName: award.seasonName, seasonStartAt: award.seasonStartAt, ...towerSeasonBadge(award.place, award.seasonName),
      })),
    };
  }, { timeout: 5000, maxWait: 1000 });
}

const actorSchema = z.object({ userId: id, communityId: id });

export type TowerHallOfFameEntry = { place: number; displayName: string; floors: number | null; difficultWins: number | null; emoji: string; exAequo: boolean };
export type TowerHallOfFameSeason = { seasonStartAt: Date; seasonName: string; entries: TowerHallOfFameEntry[] };

/**
 * Hall of Fame PERMANENT d'une communauté : tous les podiums attribués, du plus récent au plus ancien, avec le
 * classement figé à l'attribution. Jamais expiré : un membre parti ensuite reste (sous son pseudo, ou « Ancien
 * membre » pour un compte supprimé). Le lecteur doit être membre actif d'une communauté active aux défis Tower
 * activés ; drapeaux `TOWER_CHALLENGES_ENABLED` et `TOWER_SEASON_AWARDS_ENABLED` requis (table jamais lue sinon).
 */
export async function getTowerHallOfFame(input: unknown) {
  const parsed = actorSchema.safeParse(input);
  if (!parsed.success) return { status: "INVALID" } as const;
  if (!enabled()) return { status: "DISABLED" } as const;
  const { userId, communityId } = parsed.data;
  return prisma.$transaction(async tx => {
    const access = await tx.$queryRaw<{ ok: boolean }[]>`
      SELECT true AS ok FROM "Membership" m JOIN "Community" c ON c.id = m."communityId"
      WHERE m."userId" = ${userId} AND m."communityId" = ${communityId}
        AND m.status = 'ACTIVE' AND c.status = 'ACTIVE' AND c."towerChallengesEnabled" = true
    `;
    if (!access.length) return { status: "UNAVAILABLE" } as const;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const rows = await scopedDb.towerSeasonAward.findMany({
      where: { communityId, place: { gte: 1, lte: TOWER_AWARD_PLACES }, seasonStartAt: { gte: TOWER_FIRST_AWARDED_SEASON_START } },
      orderBy: [{ seasonStartAt: "desc" }, { place: "asc" }, { userId: "asc" }],
      select: { place: true, seasonName: true, seasonStartAt: true, floors: true, difficultWins: true, user: { select: { discordName: true } } },
    });
    const seasons: TowerHallOfFameSeason[] = [];
    for (const row of rows) {
      let season = seasons[seasons.length - 1];
      if (!season || season.seasonStartAt.getTime() !== row.seasonStartAt.getTime()) {
        season = { seasonStartAt: row.seasonStartAt, seasonName: row.seasonName, entries: [] };
        seasons.push(season);
      }
      season.entries.push({
        place: row.place, displayName: row.user.discordName, floors: row.floors, difficultWins: row.difficultWins,
        emoji: towerSeasonBadge(row.place, row.seasonName).emoji, exAequo: false,
      });
    }
    for (const season of seasons) {
      for (const entry of season.entries) {
        entry.exAequo = season.entries.filter(other => other.place === entry.place).length > 1;
      }
    }
    return { status: "HALL", seasons } as const;
  }, { timeout: 5000, maxWait: 1000 });
}
