/**
 * Adresses des images publiques gardées sur le serveur maison (`MEDIA_DIR`) : `<AUTH_URL>/media/<chemin>`. Pur, sans accès au
 * disque ni module Node : lisible depuis `banner-url.ts`, aussi chargé dans le navigateur (où `MEDIA_DIR` n'existe pas).
 */
const PREFIX = "/media/";

export function isLocalMedia(): boolean {
  return Boolean(process.env.MEDIA_DIR?.trim());
}

function origin(): string | null {
  try { return new URL(process.env.AUTH_URL ?? "").origin; } catch { return null; }
}

export function localMediaUrl(pathname: string): string {
  const base = origin();
  if (!base) throw new Error("AUTH_URL manque : adresse d'image impossible");
  return `${base}${PREFIX}${pathname}`;
}

/** Chemin du fichier si l'adresse est une image de CE serveur, sinon `null`. */
export function localMediaPathname(raw: string): string | null {
  if (!isLocalMedia()) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.origin !== origin() || !url.pathname.startsWith(PREFIX) || url.search || url.username || url.password) return null;
  return url.pathname.slice(PREFIX.length);
}
