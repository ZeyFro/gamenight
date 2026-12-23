/**
 * Interrupteur de la boîte à idées (V02), ÉTEINT par défaut : `IDEA_BOX_ENABLED=true` (exactement) l'allume. Allumage dans Vercel par
 * ChatGPT ou Maxime, jamais par un agent. Éteint : ni lecture, ni écriture.
 */
export function isIdeaBoxEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.IDEA_BOX_ENABLED === "true";
}
