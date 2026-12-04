// Tower : attribution d'équipe liée au jeu (PR 1/3). Un défi d'équipe n'est attribué que pour un jeu possédé par au
// moins 2 membres actifs de l'équipe ; de préférence le plus partagé s'il y a un choix. Fonctions pures, sans base.

/** Nombre minimal de membres actifs de l'équipe devant posséder le jeu pour qu'un défi lui soit attribuable. */
export const TOWER_TEAM_CHALLENGE_MIN_OWNERS = 2;

export type TeamChallengeCandidate = { id: string; gameId: string | null };

/**
 * Parmi des candidats d'équipe (chacun exigeant un jeu), choisit un défi dont le jeu est possédé par au moins
 * `TOWER_TEAM_CHALLENGE_MIN_OWNERS` membres actifs, en préférant le jeu le plus partagé dans l'équipe. Un candidat
 * sans jeu (`gameId` null) n'est jamais éligible. `random` renvoie un entier dans [0, n).
 */
export function selectTeamChallengeDefinition<T extends TeamChallengeCandidate>(
  candidates: readonly T[],
  ownerCountByGameId: ReadonlyMap<string, number>,
  random: (n: number) => number,
): T | null {
  const eligible = candidates.filter(
    (candidate) => candidate.gameId !== null && (ownerCountByGameId.get(candidate.gameId) ?? 0) >= TOWER_TEAM_CHALLENGE_MIN_OWNERS,
  );
  if (!eligible.length) return null;
  const maxOwners = Math.max(...eligible.map((candidate) => ownerCountByGameId.get(candidate.gameId as string) ?? 0));
  const mostShared = eligible.filter((candidate) => (ownerCountByGameId.get(candidate.gameId as string) ?? 0) === maxOwners);
  return mostShared[random(mostShared.length)] ?? null;
}
