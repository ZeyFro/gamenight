import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import type { TowerSchoolSeason } from "@/lib/tower-challenge-seasons";
import { SESSION_VALIDATED_BONUS_MIN_PARTICIPANTS } from "@/lib/xp";
import { NO_ACTIVITY, type SeasonPassActivity } from "./rules";

/**
 * Le bonus « soirée validée » (R04) est en Production depuis le 20/12/2026. Avant, une soirée validée se retrouve par le gain
 * `PARTICIPATE`, versé au même moment aux mêmes joueurs. Un jour de marge : une soirée présente dans les deux ne compte qu'une fois.
 */
const VALIDATED_BONUS_LIVE = new Date("2026-12-21T00:00:00Z");

/** Soirées validées de la saison, une ligne au plus par (membre, soirée). */
async function validatedSessions(communityId: string, season: TowerSchoolSeason, userId?: string): Promise<{ userId: string; sourceId: string }[]> {
  const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
  const select = { userId: true, sourceId: true };
  const bonuses = await scopedDb.xpEvent.findMany({
    where: { communityId, userId, reason: "SESSION_VALIDATED_BONUS", createdAt: { gte: season.startAt, lt: season.endAt } }, select,
  });
  if (season.startAt >= VALIDATED_BONUS_LIVE) return bonuses;

  // Tous les joueurs de la soirée sont lus, même pour un seul membre : il en faut deux, comme pour le bonus.
  const presences = await scopedDb.xpEvent.findMany({
    where: { communityId, reason: "PARTICIPATE", createdAt: { gte: season.startAt, lt: VALIDATED_BONUS_LIVE } }, select,
  });
  const players = new Map<string, number>();
  for (const { sourceId } of presences) players.set(sourceId, (players.get(sourceId) ?? 0) + 1);
  // `PARTICIPATE` paie aussi « Jouer maintenant », qui n'est pas une soirée : seuls les identifiants de `Session` comptent.
  const sessions = await scopedDb.session.findMany({ where: { communityId, id: { in: [...players.keys()] } }, select: { id: true } });
  const eligible = new Set(sessions.map(({ id }) => id).filter((id) => (players.get(id) ?? 0) >= SESSION_VALIDATED_BONUS_MIN_PARTICIPANTS));
  const older = presences.filter((row) => eligible.has(row.sourceId) && (userId === undefined || row.userId === userId));
  return [...new Map([...bonuses, ...older].map((row) => [`${row.userId}:${row.sourceId}`, row])).values()];
}

/** Activité de la saison dans cette communauté, par membre (d'un seul si `userId` est donné). Lecture seule ; un membre sans activité est absent. */
export async function readSeasonPassActivity(communityId: string, season: TowerSchoolSeason, userId?: string): Promise<Map<string, SeasonPassActivity>> {
  const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
  const during = { gte: season.startAt, lt: season.endAt };
  const [missions, sessions, solo, team] = await Promise.all([
    scopedDb.missionAssignment.groupBy({ by: ["userId", "scope"], where: { communityId, userId, status: "COMPLETED", completedAt: during }, _count: true }),
    validatedSessions(communityId, season, userId),
    scopedDb.towerChallengeAttempt.groupBy({ by: ["userId"], where: { communityId, userId, teamId: null, status: "APPROVED", rewardedAt: during }, _sum: { rewardFloors: true } }),
    scopedDb.towerChallengeAttemptParticipant.findMany({
      where: { communityId, userId, rewardedAt: during, attempt: { teamId: { not: null }, status: "APPROVED" } },
      select: { userId: true, attempt: { select: { rewardFloors: true } } },
    }),
  ]);

  const activity = new Map<string, SeasonPassActivity>();
  const add = (member: string, key: keyof SeasonPassActivity, amount: number) => {
    const row = activity.get(member) ?? { ...NO_ACTIVITY };
    row[key] += amount;
    activity.set(member, row);
  };
  for (const row of missions) add(row.userId, row.scope === "DAILY" ? "dailyMissions" : "weeklyMissions", row._count);
  for (const row of sessions) add(row.userId, "validatedSessions", 1);
  for (const row of solo) add(row.userId, "floors", row._sum.rewardFloors ?? 0);
  for (const row of team) add(row.userId, "floors", row.attempt.rewardFloors);
  return activity;
}
