/**
 * Interrupteur d'environnement des missions (R08), ÉTEINT par défaut : `MISSIONS_ENABLED=true` l'allume (allumage dans Vercel par
 * ChatGPT, jamais par un agent). Helper UNIQUE : la progression (`recordMissionProgress`) et ses branchements aux événements
 * existants (Steam, soirée validée, boosters, recyclage, fabrication, échange) passent par lui et ne font RIEN quand il est éteint.
 */
export function isMissionsEnabled(): boolean {
  return process.env.MISSIONS_ENABLED === "true";
}
