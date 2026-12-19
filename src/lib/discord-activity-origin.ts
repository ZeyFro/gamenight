/**
 * Politique d'encadrement et d'origine de l'Activity Discord (C099).
 *
 * - Encadrement (iframe) : UNIQUEMENT `https://discord.com` et `https://*.discordsays.com`, et seulement pour `/discord/activity`
 *   (les autres pages restent `frame-ancestors 'none'` + `X-Frame-Options: DENY`). Pas de `*`, pas de http.
 * - Origine d'un appel d'API : l'Activity est servie depuis `https://<DISCORD_CLIENT_ID>.discordsays.com` (proxy Discord), donc
 *   l'en-tête `Origin` d'un appel venu de l'Activity est ce sous-domaine, jamais l'hôte de l'application. Sont acceptés : l'origine de
 *   l'application elle-même et le sous-domaine discordsays de CETTE application (identifiant numérique exact, comparé en égalité
 *   stricte). Tout le reste est refusé : absence d'en-tête, http, autre sous-domaine, sous-domaine imbriqué, hôte étranger qui
 *   contient « discordsays.com » dans son chemin ou son nom.
 */
export const DISCORD_ACTIVITY_FRAME_ANCESTORS = "https://discord.com https://*.discordsays.com";

const CLIENT_ID = /^[0-9]{16,20}$/;

export function isAllowedActivityOrigin(
  origin: string | null | undefined,
  { appOrigin, clientId }: { appOrigin: string; clientId?: string | null },
): boolean {
  if (!origin) return false;
  if (origin === appOrigin) return true;
  const id = clientId?.trim();
  if (!id || !CLIENT_ID.test(id)) return false;
  return origin === `https://${id}.discordsays.com`;
}
