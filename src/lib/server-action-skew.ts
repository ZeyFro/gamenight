/**
 * Détection du décalage de version Next.js sur un appel de Server Action (bug S10, docs/ALLUMAGES.md § « Décalage de
 * version »). Un formulaire resté ouvert dans le navigateur pendant un redeploy Vercel référence un identifiant de
 * Server Action qui n'existe plus sur le nouveau déploiement ; Next.js rejette l'appel avec un message contenant
 * « Failed to find Server Action » (ou, selon la version, « was not found on the server »). Pure, testable sans DOM.
 */
export function isServerActionSkewError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return /failed to find server action|was not found on the server/i.test(message);
}
