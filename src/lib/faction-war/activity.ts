import type { Prisma } from "@prisma/client";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { activeTeamMemberWhere } from "@/lib/community-teams";
import { countContributions, livingFactions, rankFactions, type FactionContributions, type FactionEvent, type FactionStanding } from "./rules";

export interface CountedPeriod { countsFrom: Date; endAt: Date }

/** Actions de la communauté pendant la guerre, lues dans les registres existants. Rien n'est écrit. */
async function readEvents(tx: Prisma.TransactionClient, communityId: string, { countsFrom, endAt }: CountedPeriod): Promise<FactionEvent[]> {
  const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
  const during = { gte: countsFrom, lt: endAt };
  const [missions, gains, solo, team] = await Promise.all([
    scopedDb.missionAssignment.findMany({ where: { communityId, status: "COMPLETED", completedAt: during }, select: { userId: true, scope: true, completedAt: true } }),
    scopedDb.xpEvent.findMany({
      // Une heure Steam payée a la clé « <jour>:h<n> » : le bonus de partie détectée partage le motif et ne compte pas une seconde fois.
      where: { communityId, createdAt: during, OR: [{ reason: "SESSION_VALIDATED_BONUS" }, { reason: "STEAM_PLAY", sourceId: { contains: ":h" } }] },
      select: { userId: true, reason: true, createdAt: true },
    }),
    scopedDb.towerChallengeAttempt.findMany({ where: { communityId, teamId: null, status: "APPROVED", rewardedAt: during }, select: { userId: true, rewardFloors: true, rewardedAt: true } }),
    scopedDb.towerChallengeAttemptParticipant.findMany({
      where: { communityId, rewardedAt: during, attempt: { teamId: { not: null }, status: "APPROVED" } },
      select: { userId: true, rewardedAt: true, attempt: { select: { rewardFloors: true } } },
    }),
  ]);
  return [
    ...missions.map(({ userId, scope, completedAt }) => ({ userId, source: scope === "DAILY" ? "dailyMission" as const : "weeklyMission" as const, units: 1, at: completedAt! })),
    ...gains.map(({ userId, reason, createdAt }) => ({ userId, source: reason === "STEAM_PLAY" ? "steamHour" as const : "validatedSession" as const, units: 1, at: createdAt })),
    ...solo.map(({ userId, rewardFloors, rewardedAt }) => ({ userId, source: "floor" as const, units: rewardFloors, at: rewardedAt! })),
    ...team.map(({ userId, attempt, rewardedAt }) => ({ userId, source: "floor" as const, units: attempt.rewardFloors, at: rewardedAt! })),
  ];
}

/**
 * Contributions et classement d'une guerre à l'instant `now`, ou à sa fin si elle est passée. Seuls les membres ACTIFS du serveur comptent ; une famille sans
 * membre actif à cet instant n'est pas classée.
 */
export async function computeFactionWar(tx: Prisma.TransactionClient, communityId: string, period: CountedPeriod, now: Date): Promise<{ contributions: FactionContributions; standings: FactionStanding[] }> {
  const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
  const until = now < period.endAt ? now : period.endAt;
  const active = activeTeamMemberWhere(communityId);
  const [events, members, departures] = await Promise.all([
    readEvents(tx, communityId, period),
    scopedDb.communityTeamMember.findMany({ where: { communityId, ...active }, select: { userId: true, teamId: true, joinedAt: true } }),
    scopedDb.factionWarDeparture.findMany({ where: { communityId, ...active, leftAt: { gt: period.countsFrom } }, select: { userId: true, teamId: true, joinedAt: true, leftAt: true } }),
  ]);
  const stints = [...departures, ...members.map((member) => ({ ...member, leftAt: null }))];
  const contributions = countContributions(events, stints, until);
  const factions = await scopedDb.communityTeam.findMany({
    where: { communityId, id: { in: [...livingFactions(stints, until)] } }, select: { id: true, name: true, color: true, emblem: true },
  });
  return { contributions, standings: rankFactions(factions.map(({ id, ...faction }) => ({ teamId: id, ...faction })), contributions) };
}
