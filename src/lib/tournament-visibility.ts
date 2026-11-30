/**
 * Visibilité des tournois (C043, décision de Maxime du 18/11/2026) : un tournoi
 * est solo ou équipes (`format`) ET public ou privé (`visibility`), par jeu.
 *
 * Un tournoi PRIVÉ n'est JAMAIS annoncé publiquement : ni webhook, ni message
 * d'annonce dans le salon. Seul son fil privé (participants, créateur et potes
 * prévenus) est créé. Un tournoi PUBLIC garde le comportement historique
 * (annonce publique puis fil public).
 */
export type TournamentVisibilityValue = "PUBLIC" | "PRIVATE";

/** Vrai si le tournoi doit être annoncé publiquement (message d'annonce + fil public). */
export function isPubliclyAnnounced(visibility: TournamentVisibilityValue | null | undefined): boolean {
  return visibility !== "PRIVATE";
}

/** Nom du fil Discord du tournoi — lisible, borné à 100 caractères (limite Discord). */
export function tournamentThreadName(name: string, tournamentId: string): string {
  const trimmed = name.trim();
  const label = trimmed.length > 0 ? `Tournoi — ${trimmed}` : `Tournoi — ${tournamentId.slice(0, 8)}`;
  return label.slice(0, 100);
}

/** Mention affichée sur la page du tournoi. */
export function tournamentVisibilityLabel(visibility: TournamentVisibilityValue): string {
  return visibility === "PRIVATE" ? "🔒 Tournoi privé" : "🌍 Tournoi public";
}
