/**
 * Cosmétiques de la Tour (V07), ÉTEINT par défaut : `TOWER_COSMETICS_ENABLED=true` (exactement) l'allume, avec
 * `PROFILE_CUSTOMIZATION_ENABLED`. Éteint : les cinq nouvelles pièces ne sont ni attribuées, ni annoncées.
 *
 * Fichier sans aucun import : la route `notification-executor` le charge dans le contrôle `rules`, qui tourne sans client Prisma (#1070).
 */
export function isTowerCosmeticsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.TOWER_COSMETICS_ENABLED === "true";
}
