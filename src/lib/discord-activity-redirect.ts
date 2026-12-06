/**
 * Lancement d'une Activity Discord (C099) : Discord charge `/` avec `frame_id`,
 * `instance_id` et `platform` (via *.discordsays.com). Si les deux identifiants sont
 * présents et non vides, on renvoie vers la page intégrée en gardant la requête telle
 * quelle. La cible est un chemin relatif : jamais d'hôte repris de la requête.
 */
export const DISCORD_ACTIVITY_PATH = "/discord/activity";

export function discordActivityRedirectTarget(pathname: string, search: string): string | null {
  if (pathname !== "/") return null;
  const params = new URLSearchParams(search);
  if (!params.get("frame_id") || !params.get("instance_id")) return null;
  return `${DISCORD_ACTIVITY_PATH}${search.startsWith("?") ? search : search ? `?${search}` : ""}`;
}
