/**
 * Réglage de confidentialité Steam UNIQUE : `User.steamPlayXpEnabled` (colonne historique de l'XP Steam, nom conservé : aucune
 * migration). Il couvre TOUTE lecture de l'activité Steam d'un joueur faite en arrière-plan : « En jeu maintenant »,
 * synchronisation d'activité, XP Steam, validation automatique des défis Tower, synchronisations périodiques de bibliothèque.
 *
 * Allumé par défaut une fois Steam lié (tâche Steam ou fenêtre R06, qui l'annonce à la visite suivante), sauf refus. Éteint : aucune lecture Steam automatique pour ce joueur, et ce qui est déjà stocké de sa présence
 * (« en jeu », dernier jeu joué) n'est plus montré aux autres. Les actions qu'il déclenche lui-même (lier Steam, « Réimporter ma
 * bibliothèque », import Family) restent possibles : elles sont explicites et nécessaires pour pouvoir activer le réglage.
 */

/** Filtre Prisma : comptes liés à Steam dont l'activité peut être lue automatiquement. */
export const STEAM_ACTIVITY_SHARED_WHERE = { steamId64: { not: null }, steamPlayXpEnabled: true } as const;

/** Pure — vrai seulement si le joueur a lié Steam ET activé le réglage. */
export function sharesSteamActivity(user: { steamId64: string | null; steamPlayXpEnabled: boolean }): boolean {
  return Boolean(user.steamId64) && user.steamPlayXpEnabled;
}
