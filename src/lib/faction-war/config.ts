/**
 * Interrupteur de la guerre des factions (S02), ÉTEINT par défaut : `FACTION_WAR_ENABLED=true` (exactement) l'allume, par Maxime ou ChatGPT, jamais par un
 * agent. Éteint : ni page, ni lecture, ni écriture, ni clôture.
 */
export function isFactionWarEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.FACTION_WAR_ENABLED === "true";
}
