export interface VercelEnvVars {
  GAMENIGHT_PUBLIC_ORIGIN?: string;
  VERCEL_ENV?: string;
  VERCEL_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
}

/** Vercel conserve ses domaines. Hors plate-forme, seule une origine HTTPS explicite est admise. */
export function resolveAppOrigin(env: VercelEnvVars): string | null {
  if (!env.VERCEL_ENV && env.GAMENIGHT_PUBLIC_ORIGIN !== undefined) {
    try {
      const url = new URL(env.GAMENIGHT_PUBLIC_ORIGIN);
      if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
      return url.origin;
    } catch {
      return null;
    }
  }
  const host =
    env.VERCEL_ENV === "production" ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_URL;
  return host ? `https://${host}` : null;
}

/** Combine `resolveAppOrigin` avec un chemin (ex. `/tournois/abc123`) — `null` si l'origine n'a pas pu être résolue. */
export function resolveAbsoluteUrl(path: string, env: VercelEnvVars): string | null {
  const origin = resolveAppOrigin(env);
  return origin ? `${origin}${path}` : null;
}
