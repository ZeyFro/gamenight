/**
 * Pastille « nouveau » du menu pour le bloc « Ça bouge sur The Tower » (retour Maxime du 16/12,
 * point 3). Aucun mécanisme de badge non lu n'existe déjà à réutiliser dans la navigation : la
 * dernière consultation est donc un horodatage en `localStorage`, jamais une nouvelle table/migration,
 * comparé à la date de la nouveauté la plus récente (calculée côté serveur dans home-whats-new.ts).
 */
export const WHATS_NEW_SEEN_STORAGE_KEY = "gn:whats-new-seen-at";

/** Vrai si une nouveauté plus récente que la dernière consultation enregistrée existe. */
export function hasUnseenWhatsNew(latestAt: string | null | undefined, seenAt: string | null | undefined): boolean {
  if (!latestAt) return false;
  if (!seenAt) return true;
  const latest = new Date(latestAt).getTime();
  const seen = new Date(seenAt).getTime();
  if (Number.isNaN(latest)) return false;
  if (Number.isNaN(seen)) return true;
  return latest > seen;
}

/** Nouvelle valeur à enregistrer après la consultation : jamais en arrière dans le temps. */
export function nextWhatsNewSeenAt(latestAt: string, currentSeenAt: string | null | undefined): string {
  if (!currentSeenAt) return latestAt;
  const latest = new Date(latestAt).getTime();
  const current = new Date(currentSeenAt).getTime();
  if (Number.isNaN(current) || latest > current) return latestAt;
  return currentSeenAt;
}
