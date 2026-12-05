export const TOURNAMENT_GAME_REQUIRED_MESSAGE = "Choisissez un jeu pour créer le tournoi.";

/**
 * Raison pour laquelle le bouton « Créer le tournoi » est grisé, ou `null`
 * s'il est actif. Le seul blocage côté client est l'absence de jeu : le nom
 * est `required` (message natif du navigateur), les places ont une valeur
 * par défaut. La validation serveur n'est pas concernée.
 */
export function tournamentCreateBlockReason(hasGame: boolean): string | null {
  return hasGame ? null : TOURNAMENT_GAME_REQUIRED_MESSAGE;
}
