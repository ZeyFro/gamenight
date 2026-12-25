import { headers } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { isReadOnlyMode, pausePath } from "@/lib/read-only";

/**
 * Pause (H03) : une action serveur s'arrête ici, avant toute lecture ou écriture, et rouvre la page où le membre se
 * trouvait avec le message de pause. Un simple affichage de page (aucun en-tête d'action) continue normalement.
 *
 * Deux formes d'action : `next-action` (JavaScript actif) et formulaire `multipart/form-data` (sans JavaScript).
 */
export async function refuseActionWhilePaused(): Promise<void> {
  if (!isReadOnlyMode()) return;
  const requestHeaders = await headers();
  const isAction = requestHeaders.has("next-action") || (requestHeaders.get("content-type") ?? "").startsWith("multipart/form-data");
  if (isAction) redirect(pausePath(requestHeaders.get("referer")), RedirectType.replace);
}
