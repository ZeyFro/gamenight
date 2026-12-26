import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { listCronCommunityIds } from "@/lib/community-isolation";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { persistServerError } from "@/lib/error-log";
import { logger } from "@/lib/logger";
import { computeFactionWar } from "./activity";
import { isFactionWarEnabled } from "./config";
import { FACTION_CLOSE_DELAY_MS, factionRewards, factionWarPeriod, winningFactions } from "./rules";

export interface FactionWarReport { communities: number; opened: number; closed: number; rewarded: number; failed: number; complete: boolean }

/** Fige le classement et donne les distinctions, en une transaction : tout ou rien. La ligne de la guerre est verrouillée, un second passage ne fait rien. */
async function closeFactionWar(communityId: string, startAt: Date, now: Date): Promise<number | null> {
  return prisma.$transaction(async (tx) => {
    const [war] = await tx.$queryRaw<{ endAt: Date; countsFrom: Date; closedAt: Date | null }[]>`
      SELECT "endAt", "countsFrom", "closedAt" FROM "FactionWar" WHERE "communityId" = ${communityId} AND "startAt" = ${startAt} FOR UPDATE`;
    if (!war || war.closedAt) return null;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const { contributions, standings } = await computeFactionWar(tx, communityId, war, now);
    const active = new Set((await tx.membership.findMany({ where: { communityId, status: "ACTIVE" }, select: { userId: true } })).map(({ userId }) => userId));
    const { count } = await scopedDb.factionWarReward.createMany({
      data: factionRewards(contributions, winningFactions(standings)).filter(({ userId }) => active.has(userId)).map((reward) => ({ ...reward, communityId, warStartAt: startAt })),
      skipDuplicates: true,
    });
    await scopedDb.factionWar.update({
      where: { communityId_startAt: { communityId, startAt } },
      data: { closedAt: now, standings: standings as unknown as Prisma.InputJsonValue },
    });
    // Ces passages sont finis avant la guerre suivante : ils ne serviront plus.
    await scopedDb.factionWarDeparture.deleteMany({ where: { communityId, leftAt: { lte: war.endAt } } });
    return count;
  }, { timeout: 30_000, maxWait: 5_000 });
}

/**
 * Clôt les guerres finies depuis une heure, puis ouvre celle du mois. Appelée par `/api/cron/faction-war`, à n'importe quelle cadence : rejouable, sans doublon,
 * et une clôture manquée est rattrapée au passage suivant. Aucun message Discord.
 *
 * La toute première guerre compte à partir de son ouverture : les changements de famille antérieurs sont inconnus. Les suivantes comptent dès le 1er à minuit.
 */
export async function runFactionWars(deadline: Date, now: Date = new Date()): Promise<FactionWarReport> {
  const report: FactionWarReport = { communities: 0, opened: 0, closed: 0, rewarded: 0, failed: 0, complete: true };
  if (!isFactionWarEnabled()) return report;
  const { startAt, endAt } = factionWarPeriod(now);
  const communities = await prisma.community.findMany({
    where: { id: { in: await listCronCommunityIds() }, status: "ACTIVE", communityTeamsEnabled: true }, orderBy: { id: "asc" }, select: { id: true },
  });
  for (const { id: communityId } of communities) {
    if (Date.now() >= deadline.getTime()) return { ...report, complete: false };
    report.communities += 1;
    try {
      const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
      const previous = await scopedDb.factionWar.count({ where: { communityId, endAt: startAt } });
      report.opened += (await scopedDb.factionWar.createMany({ data: [{ communityId, startAt, endAt, countsFrom: previous > 0 ? startAt : now }], skipDuplicates: true })).count;
      const due = await scopedDb.factionWar.findMany({
        where: { communityId, closedAt: null, endAt: { lte: new Date(now.getTime() - FACTION_CLOSE_DELAY_MS) } }, orderBy: { startAt: "asc" }, select: { startAt: true },
      });
      for (const war of due) {
        const rewarded = await closeFactionWar(communityId, war.startAt, now);
        if (rewarded === null) continue;
        report.closed += 1;
        report.rewarded += rewarded;
      }
    } catch (error) {
      report.failed += 1;
      logger.error("faction-war", error, { communityId });
      persistServerError("cron:faction-war", error, { route: "cron/faction-war" });
    }
  }
  return report;
}
