/**
 * Interrupteur des mini-jeux (J01 : quiz et duel de cartes), ÉTEINT par défaut : `MINI_GAMES_ENABLED=true` (exactement) l'allume.
 * Allumage dans Vercel par ChatGPT ou Maxime, jamais par un agent. Éteint : ni page, ni lien, ni lecture, ni écriture.
 */
export function isMiniGamesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.MINI_GAMES_ENABLED === "true";
}
