import { NextResponse, type NextRequest } from "next/server";
import { discordActivityRedirectTarget } from "@/lib/discord-activity-redirect";
import { hasAdminAccess, hasTowerModerationAccess } from "@/lib/admin";
import { DISCORD_ACTIVITY_FRAME_ANCESTORS } from "@/lib/discord-activity-origin";

/**
 * Refus d'accès admin AVANT l'envoi de la réponse (S01, production du 01/12/2026).
 *
 * Constat : un non-admin voyait une page 404 servie en HTTP 200 sur `/admin`, et
 * `/admin/journal` le renvoyait ensuite à l'accueil. Cause : `src/app/loading.tsx`
 * ouvre une frontière Suspense à la racine, donc Next.js envoie l'en-tête (200) et
 * la coquille avant que `requireAdmin()` de la page n'ait répondu ; un `redirect()`
 * ou un `notFound()` exécuté après le premier octet ne peut plus changer le statut.
 *
 * Next.js 16 exécute `proxy.ts` sur le runtime Node, avant le rendu : on y prend la
 * décision avec `hasAdminAccess()` (lecture seule, sans les effets de bord de
 * `getCurrentUser`) et on répond 404 pour tout le monde sauf un admin. La page
 * garde son propre `requireAdmin()` : le refus est décidé deux fois, jamais une.
 *
 * Aucun contenu d'administration, aucun nom, aucun rôle n'est renvoyé dans le 404 :
 * l'existence de la page n'est pas confirmée.
 */
const NOT_FOUND_HTML = [
  "<!doctype html>",
  '<html lang="fr">',
  "<head>",
  '<meta charset="utf-8">',
  '<meta name="robots" content="noindex">',
  "<title>Page introuvable</title>",
  "</head>",
  '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0b0f;color:#e7e7ea;font-family:system-ui,sans-serif">',
  "<main><h1 style=\"font-size:1.25rem;font-weight:600\">Page introuvable</h1>",
  '<p style="opacity:.75;margin-top:.5rem">Cette adresse n’existe pas.</p></main>',
  "</body>",
  "</html>",
].join("");

export async function proxy(request: NextRequest) {
  // C099 : lancement d'une Activity Discord sur `/` (frame_id + instance_id). 307, cible relative
  // au même hôte, requête conservée ; sans les deux paramètres `/` est inchangé.
  const { pathname, search } = request.nextUrl;
  if (pathname === "/") {
    const target = discordActivityRedirectTarget(pathname, search);
    if (!target) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = "/discord/activity";
    const redirect = NextResponse.redirect(url, 307);
    // La redirection n'est jamais un document affiché ; on l'aligne pourtant sur la page cible (mêmes ancêtres autorisés, et
    // seulement ceux-là) plutôt que de la laisser porter un « frame-ancestors 'none' » contradictoire.
    redirect.headers.set("Content-Security-Policy", `frame-ancestors ${DISCORD_ACTIVITY_FRAME_ANCESTORS}`);
    redirect.headers.delete("X-Frame-Options");
    return redirect;
  }
  if (await hasAdminAccess() || await hasTowerModerationAccess(pathname)) return NextResponse.next();
  return new NextResponse(NOT_FOUND_HTML, {
    status: 404,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}

export const config = { matcher: ["/", "/admin", "/admin/:path*"] };
