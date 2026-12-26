import { prisma } from "@/lib/prisma";
import { listCronCommunityIds } from "@/lib/community-isolation";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { earnedKeysFor, isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";
import { isTowerCosmeticsEnabled } from "@/lib/tower-cosmetics-flag";
import { getTowerPersonalRank } from "@/lib/tower-ranks";

/** Premier étage récompensé : en dessous, rien à donner. */
const FIRST_REWARDED_FLOOR = 10;

/**
 * V07 : donne à chaque membre actif les cosmétiques des étages DÉJÀ atteints, sans action de sa part. Appelée par le cron
 * `notification-executor` : elle rattrape l'existant au premier passage, puis donne les nouveaux dans la foulée.
 *
 * - Étages gagnés depuis toujours sur CE serveur (`TowerChallengeProgress.floorsClimbed`), que rien ne remet à zéro.
 * - Une seule fois : clé unique (serveur, membre, objet, source) de `ProfileEntitlement`. Une ligne révoquée par un administrateur
 *   existe toujours : elle n'est ni recréée ni réactivée.
 * - Aucun message Discord, aucune notification, aucune XP.
 */
export async function grantTowerCosmetics(now: Date = new Date()): Promise<{ granted: number }> {
  let granted = 0;
  if (!isTowerCosmeticsEnabled() || !isProfileCustomizationEnabled()) return { granted };
  for (const communityId of await listCronCommunityIds()) {
    const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
    const climbers = await scopedDb.towerChallengeProgress.findMany({
      where: {
        communityId, floorsClimbed: { gte: FIRST_REWARDED_FLOOR }, community: { towerChallengesEnabled: true },
        user: { memberships: { some: { communityId, status: "ACTIVE" } } },
      },
      select: { userId: true, floorsClimbed: true },
    });
    // Seulement ce que les étages donnent : saisons, tournois et défis restent attribués à l'ouverture de la personnalisation.
    const due = climbers.flatMap(({ userId, floorsClimbed }) => earnedKeysFor({
      floors: floorsClimbed, grade: getTowerPersonalRank(floorsClimbed, 0), seasonsCompleted: 0, tournamentWins: 0, challengesValidated: 0,
    }).map((key) => ({ userId, key })));
    if (due.length === 0) continue;
    const held = new Set((await scopedDb.profileEntitlement.findMany({
      where: { communityId, source: "EARNED", userId: { in: climbers.map(({ userId }) => userId) } }, select: { userId: true, key: true },
    })).map(({ userId, key }) => `${userId}:${key}`));
    const missing = due.filter(({ userId, key }) => !held.has(`${userId}:${key}`));
    if (missing.length === 0) continue;
    const { count } = await scopedDb.profileEntitlement.createMany({
      data: missing.map((row) => ({ communityId, ...row, source: "EARNED" as const, reason: "étage de la Tour", startsAt: now })),
      skipDuplicates: true,
    });
    granted += count;
  }
  return { granted };
}
