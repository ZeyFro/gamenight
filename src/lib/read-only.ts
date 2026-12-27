/**
 * Mode lecture seule (H03) : `READ_ONLY_MODE=true` met GameNight en pause. Les pages se lisent, rien ne s'écrit.
 * Sert au site de secours pendant que le serveur principal garde la base à jour, et pendant une bascule.
 *
 * Trois niveaux, du plus poli au plus sûr :
 *  1. refus en amont : `getCurrentUser` (toutes les actions serveur), routes API, interactions Discord, connexion ;
 *  2. `isVercelPreview()` rend `true` : crons, file de notifications, webhooks, bot, push et worker vocal sont coupés ;
 *  3. le client Prisma refuse toute écriture (`guardReadOnly`), même si un chemin a échappé aux deux premiers.
 *
 * L'environnement est toujours passé en paramètre : aucun réglage n'est figé à la construction.
 */
type Env = Record<string, string | undefined>;

export const READ_ONLY_MESSAGE = "GameNight est en pause, retour bientôt.";
export const READ_ONLY_DIGEST = "GN_READ_ONLY";
/** Paramètre d'adresse posé après un refus : le bandeau ajoute alors que rien n'a été enregistré. */
export const PAUSE_PARAM = "pause";

export function isReadOnlyMode(env: Env = process.env): boolean {
  return env.READ_ONLY_MODE === "true";
}

/** `digest` est conservé par Next en production : l'écran d'erreur reconnaît la pause sans lire le message. */
export class ReadOnlyError extends Error {
  readonly digest = READ_ONLY_DIGEST;
  constructor(readonly operation: string) {
    super(READ_ONLY_MESSAGE);
    this.name = "ReadOnlyError";
  }
}

/** Avant une écriture hors base (fichiers Vercel Blob). */
export function assertWritable(operation: string): void {
  if (isReadOnlyMode()) throw new ReadOnlyError(operation);
}

/** Refus d'une route API qui écrit ; `null` hors pause. */
export function pauseResponse(): Response | null {
  if (!isReadOnlyMode()) return null;
  return Response.json(
    { error: "read_only", message: READ_ONLY_MESSAGE },
    { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "300" } },
  );
}

/** Adresse interne à rouvrir après un refus. Seul le chemin du `Referer` est gardé : jamais un autre site. */
export function pausePath(referer: string | null, now = Date.now()): string {
  let path = "/";
  const params = new URLSearchParams();
  if (referer && URL.canParse(referer)) {
    const url = new URL(referer);
    path = `/${url.pathname.replace(/^\/+/, "")}`;
    for (const [key, value] of url.searchParams) if (key !== PAUSE_PARAM) params.append(key, value);
  }
  // L'heure change à chaque refus : un deuxième clic est annoncé lui aussi.
  params.set(PAUSE_PARAM, String(now));
  return `${path}?${params}`;
}

/** Refus d'une route qu'on ouvre dans le navigateur (connexion, liaison Steam) ; `null` hors pause. */
export function pauseRedirect(path = "/"): Response | null {
  if (!isReadOnlyMode()) return null;
  return new Response(null, { status: 303, headers: { Location: pausePath(`http://interne${path}`), "Cache-Control": "no-store" } });
}
