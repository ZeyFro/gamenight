import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { getTeamDailyTowerChallenge } from "@/lib/tower-challenges";
import { getTowerParisDayKey, isTowerTeamDailyDue } from "@/lib/tower-challenge-rules";
import { towerTransactionBudget, setTowerStatementDeadline } from "@/lib/tower-deadline";
import { logger } from "@/lib/logger";

/** `noChallenge` : familles sans aucun défi possible (aucun jeu éligible). Ce n'est pas une panne (docs/ALLUMAGES.md). */
export type TowerTeamDailySummary = { checked: number; failed: number; complete: boolean; noChallenge?: number };

export async function assignDailyTowerTeamChallenges(deadline: Date): Promise<TowerTeamDailySummary> {
  const summary: TowerTeamDailySummary = { checked: 0, failed: 0, complete: false };
  const guildId = process.env.TOWER_DISCORD_GUILD_ID;
  if (process.env.TOWER_CHALLENGES_ENABLED !== "true") return summary;
  // Interrupteur d'attribution quotidienne (28/11/2026) : éteint = AUCUNE nouvelle attribution d'équipe, quel que soit l'appelant
  // (route tower-team-daily, executor via settleDueTowerChallenges, rattrapage). Les défis déjà attribués ne sont pas touchés.
  if (process.env.TOWER_TEAM_DAILY_ENABLED !== "true") return { checked: 0, failed: 0, complete: true };
  if (!/^[0-9]{16,20}$/.test(guildId ?? "")) return summary;
  if (!Number.isFinite(deadline.getTime()) || Date.now() >= deadline.getTime() - 5) return summary;
  // Garde unique côté service (cron, executor, rattrapage) : décision du 17/11/2026.
  if (!isTowerTeamDailyDue(new Date(Date.now()))) return { checked: 0, failed: 0, complete: true };
  const requestKey = "team-" + getTowerParisDayKey(new Date(Date.now()));

  const teams = await prisma.$transaction(async (tx) => {
    await setTowerStatementDeadline(tx, deadline);
    const community = await tx.community.findFirst({
      where: {
        discordGuildId: guildId,
        status: "ACTIVE",
        towerChallengesEnabled: true,
        communityTeamsEnabled: true,
      },
      select: { id: true },
    });
    if (!community) return [];

    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [community.id], includesDefault: false });
    await setTowerStatementDeadline(tx, deadline);
    return scopedDb.communityTeam.findMany({
      where: {
        communityId: community.id,
        towerChallengeAttempts: { none: { requestKey } },
        members: {
          some: {
            user: {
              memberships: { some: { communityId: community.id, status: "ACTIVE" } },
            },
          },
        },
      },
      orderBy: { id: "asc" },
      take: 101,
      select: {
        id: true,
        communityId: true,
        members: {
          where: {
            user: {
              memberships: { some: { communityId: community.id, status: "ACTIVE" } },
            },
          },
          // joinedAt peut être identique pour des membres créés au même instant.
          // Une clé secondaire garantit un choix stable (notamment pour les verrous/contre-tests).
          orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
          take: 1,
          select: { userId: true },
        },
      },
    });
  }, towerTransactionBudget(deadline, { timeout: 5000, maxWait: 1000 }));

  let visited = 0;
  for (const team of teams.slice(0, 100)) {
    if (Date.now() >= deadline.getTime() - 5) break;
    const actor = team.members[0];
    if (!actor) { summary.failed++; visited++; continue; }
    try {
      const result = await getTeamDailyTowerChallenge({
        communityId: team.communityId,
        userId: actor.userId,
        teamId: team.id,
      }, deadline);
      if (result.status === "TEAM_CHALLENGE") summary.checked += 1;
      else if (result.status === "NO_CHALLENGE") summary.noChallenge = (summary.noChallenge ?? 0) + 1;
      else {
        summary.failed += 1;
        logger.error("tower:team-daily", `Attribution refusée : ${result.status}`, { communityId: team.communityId, teamId: team.id });
      }
    } catch (error) {
      summary.failed += 1;
      logger.error("tower:team-daily", error, { communityId: team.communityId, teamId: team.id });
    }
    visited++;
  }
  summary.complete = visited === teams.length && summary.failed === 0;
  return summary;
}
