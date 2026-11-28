/**
 * Choix « Annoncer dans le salon des tournois » du formulaire de création (décision de Maxime du 28/11/2026,
 * après l'incident du tournoi de test « [TEST] C001 tournoi » annoncé publiquement sans destinataire choisi).
 *
 * - Le formulaire envoie toujours le marqueur caché `announceChoice=1` et la case `announcePublicly`, cochée par
 *   défaut. Case cochée : comportement historique (annonce publique, fil, mentions et MP des potes cochés).
 *   Case décochée : aucun message Discord (ni annonce, ni fil, ni MP, ni webhook) ; le tournoi reste sur le site.
 * - Sans le marqueur (ancien formulaire encore ouvert dans un onglet, autre appelant), le comportement historique
 *   est conservé : une case absente ne doit pas couper l'annonce en silence.
 */
export const TOURNAMENT_ANNOUNCE_CHOICE_MARKER = "announceChoice";
export const TOURNAMENT_ANNOUNCE_FIELD = "announcePublicly";

export function wantsTournamentAnnouncement(formData: Pick<FormData, "get">): boolean {
  if (formData.get(TOURNAMENT_ANNOUNCE_CHOICE_MARKER) !== "1") return true;
  return formData.get(TOURNAMENT_ANNOUNCE_FIELD) === "on";
}
