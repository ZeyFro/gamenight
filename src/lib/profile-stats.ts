import { getActiveScopedPrisma } from "@/lib/community-scoped-client";
import { prisma } from "@/lib/prisma";
import { getScoreboard } from "@/lib/scoreboard";
import { getScoreboardCommunityId } from "@/lib/community-access";
import { writeCommunityIdForUser } from "@/lib/community-stats";

export interface ProfileStats {
  /**
   * Gains `PARTICIPATE` du registre, depuis toujours : soirées (versés à la fin du vote, même annulée ensuite ou pas encore
   * jouée) et « Jouer maintenant ». Ce n'est PAS le nombre de soirées jouées d'une année (bilan : soirées terminées seulement),
   * d'où le libellé « Participations ». La purge à 7 jours empêche de recalculer l'un à partir de l'autre.
   */
  sessionsParticipated: number;
  libraryCount: number;
  sessionsCreated: number;
  superlativesWon: number;
  streakCount: number;
}

/**
 * Les 5 stats affichées en cartes sur le profil rich (PR 8/9). Formes de
 * requêtes volontairement proches de celles de `src/lib/badges.ts` (même
 * définitions : participation = `XpEvent` PARTICIPATE, etc.) mais PAS
 * mutualisées avec elles — ce sont deux préoccupations différentes
 * (afficher 5 nombres vs. vérifier 15 critères de déblocage), et
 * badges.ts calcule volontairement une seule stat à la fois (déclencheurs
 * ciblés) là où ce fichier a besoin du bundle complet pour une seule page.
 */
export async function getProfileStats(
  userId: string,
  streakCount: number
): Promise<ProfileStats> {
  const scopedDb = await getActiveScopedPrisma(userId);
  const communityId = await writeCommunityIdForUser(userId);
  const progressCommunity = { communityId: { in: communityId ? [communityId] : [] } };
  const [sessionsParticipated, libraryCount, sessionsCreated, superlativesWon] =
    await Promise.all([
      scopedDb.xpEvent.count({ where: { userId, ...progressCommunity, reason: "PARTICIPATE" } }),
      prisma.userGame.count({ where: { userId, owned: true } }),
      // Chantier nettoyage réel du stockage (V2, suite) — même correctif
      // que `checkSessionsCreatedBadges` (src/lib/badges.ts) : compte les
      // `XpEvent` `CREATE_SESSION`, jamais les lignes `Session` (purgeables).
      scopedDb.xpEvent.count({ where: { userId, ...progressCommunity, reason: "CREATE_SESSION" } }),
      scopedDb.superlativeAward.count({ where: { winnerUserId: userId } }),
    ]);

  return { sessionsParticipated, libraryCount, sessionsCreated, superlativesWon, streakCount };
}

/**
 * Rang global par XP (`#N sur X`), affiché dans l'en-tête du profil
 * (lien cliquable vers `/classement`, PR 9/9). Reste une simple requête
 * de comptage plutôt que de réutiliser `getScoreboard("global")` — cette
 * page n'a besoin que de sa propre position, pas du classement complet
 * de tout le groupe.
 */
export async function getGlobalRank(
  xpTotal: number,
  viewerId: string,
): Promise<{ position: number; total: number }> {
  const users = await getScoreboard("global", { communityId: await getScoreboardCommunityId(viewerId) });
  return { position: users.filter((u) => u.periodXp > xpTotal).length + 1, total: users.length };
}
