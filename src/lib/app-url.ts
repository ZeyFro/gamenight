export interface VercelEnvVars {
  VERCEL_ENV?: string;
  VERCEL_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  /** Hors Vercel seulement (serveur maison) : adresse publique HTTPS de l'app. */
  AUTH_URL?: string;
}

/**
 * Sprint 5 suite (lien Discord annonce tournoi) — origine absolue de
 * l'app, sans domaine codé en dur : dérivée des variables que Vercel
 * injecte automatiquement à l'exécution, sur TOUT déploiement (Production
 * comme Preview), sans configuration côté projet — jamais lues nulle part
 * ailleurs dans ce dépôt avant ce chantier (confirmé par recherche avant
 * d'écrire ce fichier).
 *
 * - `VERCEL_ENV === "production"` → `VERCEL_PROJECT_PRODUCTION_URL`, le
 *   domaine stable assigné à la Production (ou le domaine personnalisé
 *   s'il y en a un).
 * - Sinon (Preview, ou toute autre valeur) → `VERCEL_URL`, l'URL unique
 *   du déploiement courant — c'est justement ce qu'on veut pour un lien
 *   Preview : pointer vers CE déploiement, pas vers la Production.
 *
 * Renvoie `null` si aucune des deux n'est disponible (dev local, ou —
 * cas qui ne devrait jamais arriver sur Vercel — variables absentes) :
 * à l'appelant de dégrader explicitement (jamais un lien construit sur
 * une chaîne vide/`"undefined"`).
 */
export function resolveAppOrigin(env: VercelEnvVars): string | null {
  // Hors Vercel : aucune variable VERCEL_*, on reprend AUTH_URL si elle est en HTTPS
  // (jamais le `http://localhost` du développement).
  if (!env.VERCEL_ENV && !env.VERCEL_URL && env.AUTH_URL?.startsWith("https://")) {
    return env.AUTH_URL.replace(/\/+$/, "");
  }
  const host =
    env.VERCEL_ENV === "production" ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_URL;
  return host ? `https://${host}` : null;
}

/**
 * Origine publique unique des liens envoyés à des personnes : `AUTH_URL` si elle est en HTTPS (comportement historique des
 * annonces), sinon l'origine du déploiement Vercel. `null` en développement local : jamais de `http://localhost` sur Discord.
 */
export function publicAppOrigin(env: VercelEnvVars = process.env as VercelEnvVars): string | null {
  if (env.AUTH_URL?.startsWith("https://")) return env.AUTH_URL.replace(/\/+$/, "");
  return resolveAppOrigin(env);
}

/** Lien complet pour un message ; sans origine publique, un texte lisible plutôt qu'une adresse inutilisable. */
export function publicLink(path: string, env?: VercelEnvVars): string {
  const origin = publicAppOrigin(env);
  return origin ? `${origin}${path}` : "sur GameNight";
}

/**
 * Adresse publique de la demande en cours, pour les redirections et les liens renvoyés à la personne. Sur le serveur maison,
 * `request.url` vaut `https://localhost:3000` (le serveur Node écoute en local derrière le tunnel) : on prend alors
 * `AUTH_URL`. Sur Vercel et en développement, l'adresse de la demande, comme avant.
 */
export function requestOrigin(request: Request, env: VercelEnvVars = process.env as VercelEnvVars): string {
  if (!env.VERCEL_ENV && !env.VERCEL_URL && env.AUTH_URL?.startsWith("https://")) return new URL(env.AUTH_URL).origin;
  return new URL(request.url).origin;
}

/** Combine `resolveAppOrigin` avec un chemin (ex. `/tournois/abc123`) — `null` si l'origine n'a pas pu être résolue. */
export function resolveAbsoluteUrl(path: string, env: VercelEnvVars): string | null {
  const origin = resolveAppOrigin(env);
  return origin ? `${origin}${path}` : null;
}
