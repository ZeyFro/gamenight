/**
 * Interrupteur du pass de saison gratuit (S01), ÉTEINT par défaut : `SEASON_PASS_ENABLED=true` (exactement) l'allume. Allumage dans
 * Vercel par ChatGPT ou Maxime, jamais par un agent. Éteint : ni lecture, ni écriture, ni attribution de fin de saison.
 */
export function isSeasonPassEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.SEASON_PASS_ENABLED === "true";
}
