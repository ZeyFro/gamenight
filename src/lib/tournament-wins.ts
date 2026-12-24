import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";

/** `<tournoi>:1st` (individuel) ou `<tournoi>:1st:<joueur>` (en équipe), voir `announceTournamentFinalization`. */
const WIN_SOURCE = /^(.+):1st(?::(.+))?$/;

/**
 * Tournois remportés dans une communauté, seul ou en équipe, par joueur : SEULE définition d'une victoire (profil, badges, cosmétiques).
 * Deux sources réunies par identifiant de tournoi, donc jamais comptées deux fois :
 * - le registre d'XP, qui survit à la suppression du tournoi ;
 * - le tournoi lui-même, seule trace d'une victoire sans XP (moins de 3 participants établis, ou plafond hebdomadaire atteint).
 */
export async function readTournamentWins(communityId: string, userId?: string): Promise<Map<string, Set<string>>> {
  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const [gains, tournaments] = await Promise.all([
    scopedDb.xpEvent.findMany({
      where: { communityId, userId, reason: "TOURNAMENT_RESULT", sourceId: { contains: ":1st" } }, select: { userId: true, sourceId: true },
    }),
    scopedDb.tournament.findMany({
      where: {
        status: "DONE",
        OR: userId === undefined
          ? [{ championId: { not: null } }, { championTeamId: { not: null } }]
          : [{ championId: userId }, { championTeam: { members: { some: { userId } } } }],
      },
      select: { id: true, championId: true, championTeam: { select: { members: { select: { userId: true } } } } },
    }),
  ]);
  const wins = new Map<string, Set<string>>();
  const add = (winner: string, tournamentId: string) => {
    if (userId !== undefined && winner !== userId) return;
    const won = wins.get(winner);
    if (won) won.add(tournamentId);
    else wins.set(winner, new Set([tournamentId]));
  };
  for (const gain of gains) {
    const [, tournamentId, member = gain.userId] = WIN_SOURCE.exec(gain.sourceId) ?? [];
    if (tournamentId && member === gain.userId) add(gain.userId, tournamentId);
  }
  for (const { id, championId, championTeam } of tournaments) {
    if (championId) add(championId, id);
    for (const member of championTeam?.members ?? []) add(member.userId, id);
  }
  return wins;
}

export async function countTournamentWins(userId: string, communityId: string): Promise<number> {
  return (await readTournamentWins(communityId, userId)).get(userId)?.size ?? 0;
}
