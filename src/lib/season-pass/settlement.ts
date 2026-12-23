import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { listCronCommunityIds } from "@/lib/community-isolation";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { isTcgEnabled } from "@/lib/tcg/config";
import { getTowerSchoolSeason } from "@/lib/tower-challenge-seasons";
import { readSeasonPassActivity } from "./activity";
import { isSeasonPassEnabled } from "./config";
import { isGrantable, pointsPerTier, reachedTier, SEASON_PASS_REWARDS, seasonPassPoints } from "./rules";
import { grantTier } from "./service";

/** Marge après la fin : une mission ou un étage gagné à 23 h 59 a le temps d'être enregistré. */
const SETTLEMENT_DELAY_MS = 60 * 60 * 1000;

export interface SeasonPassSettlement {
  granted: number;
  failed: number;
  /** Faux : délai atteint ou erreur, la suite est reprise au passage suivant. */
  complete: boolean;
}

/**
 * Fin de saison : donne automatiquement les paliers atteints et non récupérés. Appelée par le cron `notification-executor`.
 *
 * - Pendant la saison, note que le pass y est allumé (`SeasonPassSeason`) : une saison finie avant l'allumage ne distribue rien.
 * - Rejouable et reprenable : `grantTier` ne donne qu'une fois, un palier n'est noté terminé que si tous les membres ont été traités.
 * - Un palier bloqué (cosmétique, ou cartes fermées) n'est pas noté : il sera donné dès qu'il sera débloqué.
 * - Aucun message Discord : les montées de niveau restent dans l'application. Un membre parti ne reçoit rien.
 */
export async function settleSeasonPasses(deadline: Date, now: Date = new Date()): Promise<SeasonPassSettlement> {
  const summary: SeasonPassSettlement = { granted: 0, failed: 0, complete: true };
  if (!isSeasonPassEnabled()) return summary;
  const current = getTowerSchoolSeason(now);
  const grantable = SEASON_PASS_REWARDS.flatMap((reward, index) => (isGrantable(reward, isTcgEnabled()) ? [{ tier: index + 1, reward }] : []));

  for (const communityId of await listCronCommunityIds()) {
    const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
    const seasons = await scopedDb.seasonPassSeason.findMany({ where: { communityId }, orderBy: { seasonStartAt: "asc" } });
    if (!seasons.some(({ seasonStartAt }) => seasonStartAt.getTime() === current.startAt.getTime())) {
      await scopedDb.seasonPassSeason.createMany({ data: [{ communityId, seasonStartAt: current.startAt, seasonName: current.name, openedAt: now }], skipDuplicates: true });
    }

    for (const { seasonStartAt, settledTiers } of seasons) {
      const season = getTowerSchoolSeason(seasonStartAt);
      if (now.getTime() < season.endAt.getTime() + SETTLEMENT_DELAY_MS) continue;
      const due = grantable.filter(({ tier }) => !settledTiers.includes(tier));
      if (due.length === 0) continue;

      const [activity, claims] = await Promise.all([
        readSeasonPassActivity(communityId, season),
        scopedDb.seasonPassClaim.findMany({ where: { communityId, seasonStartAt }, select: { userId: true, tier: true } }),
      ]);
      const claimed = new Set(claims.map(({ userId, tier }) => `${userId}:${tier}`));
      let done = true;
      for (const [userId, member] of activity) {
        const reached = reachedTier(seasonPassPoints(member), pointsPerTier(season));
        try {
          for (const { tier, reward } of due) {
            if (tier > reached || claimed.has(`${userId}:${tier}`)) continue;
            if (Date.now() >= deadline.getTime()) return { ...summary, complete: false };
            const status = await grantTier({ userId, communityId }, season, tier, reward, { automatic: true, now });
            if (status === "not_member") break;
            if (status === "claimed") summary.granted += 1;
          }
        } catch (error) {
          done = false;
          summary.failed += 1;
          logger.error("season-pass", error, { communityId, userId, season: season.name });
        }
      }
      if (!done) summary.complete = false;
      else {
        await scopedDb.seasonPassSeason.update({
          where: { communityId_seasonStartAt: { communityId, seasonStartAt } },
          data: { settledTiers: [...settledTiers, ...due.map(({ tier }) => tier)].sort((a, b) => a - b) },
        });
      }
    }
  }
  return summary;
}
