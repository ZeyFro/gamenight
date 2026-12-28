/**
 * Adresses qui ne portent aucune page mais que des membres tapent ou conservent (audit liens du 04/12/2026 : /recap,
 * /dettes et /chat répondaient 404). Redirection vers la page existante la plus proche, appliquée par `next.config.ts`.
 * Aucun lien du code ne doit pointer vers ces sources (garde : `internal-links-guard.test.ts`).
 */
export const LEGACY_REDIRECTS: ReadonlyArray<{ source: string; destination: string }> = [
  // Le récap mensuel n'existe que par mois : /recap/<année>/<mois>. Sans mois, le plus proche est la page des saisons.
  { source: "/recap", destination: "/saisons" },
  { source: "/recap/:year", destination: "/saisons" },
  // Les dettes du groupe sont une carte de l'accueil, sans page propre.
  { source: "/dettes", destination: "/" },
  // Le catalogue des jeux, c'est la bibliothèque.
  { source: "/jeux", destination: "/bibliotheque" },
  // Le chat vit dans l'en-tête et dans chaque soirée, sans page propre.
  { source: "/chat", destination: "/" },
];
