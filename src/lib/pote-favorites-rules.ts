/**
 * Favoris personnels de Potes et pagination de la recherche de joueurs. Règles PURES (aucun accès base), partagées
 * par `pote-favorites.ts`, `pote-directory.ts`, la page `/potes` et ses tests.
 *
 * Interrupteur `POTE_FAVORITES_ENABLED` : éteint par défaut, actif seulement si la valeur vaut exactement `true`.
 * Éteint, aucune ligne `PoteFavorite` n'est lue ni écrite et `/potes` ne change pas.
 */
export const POTE_FAVORITES_MAX = 200;
export const POTE_DIRECTORY_PAGE_SIZE = 20;
export const POTE_DIRECTORY_MAX_PAGE = 500;

export function isPoteFavoritesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.POTE_FAVORITES_ENABLED === "true";
}

/**
 * Numéro de page 1-based. Valeur illisible, vide, négative ou nulle → page 1 ; valeur démesurée → borne haute.
 * Une page au-delà du dernier résultat renvoie une liste vide, jamais une erreur.
 */
export function normalizeDirectoryPage(raw: unknown): number {
  const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number.parseInt(raw, 10) : 1;
  if (!Number.isFinite(value) || value < 1) return 1;
  return Math.min(Math.floor(value), POTE_DIRECTORY_MAX_PAGE);
}

/** Offset SQL d'une page. */
export function directorySkip(page: number, pageSize: number = POTE_DIRECTORY_PAGE_SIZE): number {
  return (normalizeDirectoryPage(page) - 1) * pageSize;
}

/** Nombre de pages (au moins 1 : une recherche sans résultat affiche « page 1 / 1 »). */
export function directoryPageCount(total: number, pageSize: number = POTE_DIRECTORY_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(Math.max(0, Math.trunc(total)) / pageSize));
}
