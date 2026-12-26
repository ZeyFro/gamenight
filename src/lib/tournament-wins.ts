import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";

/**
 * Victoires de tournoi, seul ou en équipe : SEUL module qui les compte, avec deux lectures.
 * - RÉCOMPENSÉES (registre d'XP) : pour les badges, qui rapportent de l'XP, et leur jauge au profil. Une victoire sans XP (moins de 3 participants établis, ou
 *   plafond hebdomadaire atteint, audit 1.11) n'en débloque aucun. Survit à la suppression du tournoi.
 * - TOUTES (registre d'XP et tournois terminés encore en base) : pour les cosmétiques, sans valeur en XP.
 */

/** `<tournoi>:1st` (individuel) ou `<tournoi>:1st:<joueur>` (en équipe), voir `announceTournamentFinalization`. */
const WIN_SOURCE = /^(.+):1st(?::(.+))?$/;

/** Identifiants des tournois remportés AVEC XP, par joueur ; `userId` absent : toute la communauté. */
export async function readRewardedTournamentWins(communityId: string, userId?: string): Promise<Map<string, Set<string>>> {
  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const gains = await scopedDb.xpEvent.findMany({
    where: { communityId, userId, reason: "TOURNAMENT_RESULT", sourceId: { contains: ":1st" } }, select: { userId: true, sourceId: true },
  });
  const wins = new Map<string, Set<string>>();
  for (const gain of gains) {
    const [, tournamentId, member = gain.userId] = WIN_SOURCE.exec(gain.sourceId) ?? [];
    if (!tournamentId || member !== gain.userId) continue;
    wins.set(gain.userId, (wins.get(gain.userId) ?? new Set()).add(tournamentId));
  }
  return wins;
}

/** Victoires RÉCOMPENSÉES par de l'XP : la seule lecture permise pour débloquer un badge ou remplir sa jauge. */
export async function countRewardedTournamentWins(userId: string, communityId: string): Promise<number> {
  return (await readRewardedTournamentWins(communityId, userId)).get(userId)?.size ?? 0;
}

/** TOUTES les victoires, avec ou sans XP : les deux sources sont réunies par identifiant de tournoi, donc jamais comptées deux fois. */
export async function countAllTournamentWins(userId: string, communityId: string): Promise<number> {
  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const [rewarded, tournaments] = await Promise.all([
    readRewardedTournamentWins(communityId, userId),
    scopedDb.tournament.findMany({
      where: { status: "DONE", OR: [{ championId: userId }, { championTeam: { members: { some: { userId } } } }] }, select: { id: true },
    }),
  ]);
  return new Set([...(rewarded.get(userId) ?? []), ...tournaments.map(({ id }) => id)]).size;
}
