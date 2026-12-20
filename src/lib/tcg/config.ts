/**
 * Interrupteur d'environnement du TCG (T04/T05), ÉTEINT par défaut : `TCG_ENABLED=true` l'allume (allumage dans Vercel par
 * ChatGPT, jamais par un agent). Helper UNIQUE : tout le service `src/lib/tcg/` et ses branchements aux événements existants
 * (soirée validée, présence, synchronisation Steam) passent par lui et ne font RIEN quand il est éteint.
 */
export function isTcgEnabled(): boolean {
  return process.env.TCG_ENABLED === "true";
}
