import type { NextConfig } from "next";
import { LEGACY_REDIRECTS } from "./src/lib/legacy-redirects";
import { buildCsp, isCspReportEnabled } from "./src/lib/csp-policy";
import { DISCORD_ACTIVITY_FRAME_ANCESTORS } from "./src/lib/discord-activity-origin";

// CSP BLOQUANTE (en-tête Content-Security-Policy) depuis le 23/11/2026, après
// plusieurs semaines en Report-Only. `'unsafe-inline'` (scripts/styles) : Next
// injecte des scripts inline sans nonce — à resserrer avec des nonces plus tard.
// Le rapport des violations reste possible avec CSP_REPORT_ENABLED. `img-src https:` : covers IGDB/Steam, avatars Discord et
// bannières déjà enregistrées sur d'anciens hôtes.
const isDev = process.env.NODE_ENV !== "production";
const csp = buildCsp({ isDev, reportEnabled: isCspReportEnabled() });
const discordActivityCsp = buildCsp({ isDev, reportEnabled: isCspReportEnabled(), frameAncestors: DISCORD_ACTIVITY_FRAME_ANCESTORS });

// Lus par la bascule vers le secours (deploy/cloudflare/bascule.js). Sur Vercel, un réglage changé demande un
// redéploiement : la valeur à la construction est donc celle qui tourne.
const signature = () => [
  { key: "x-gn-app", value: "1" },
  ...(process.env.READ_ONLY_MODE === "true" ? [{ key: "x-gn-lecture-seule", value: "1" }] : []),
];

const securityHeaders = [
  ...signature(),
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // Isole le document des fenêtres cross-origin, en complément de
  // X-Frame-Options. Pas de CORP global : le flux iCal doit rester lisible
  // par les applications de calendrier externes.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Content-Security-Policy", value: csp },
  // HSTS : 2 ans, sous-domaines compris (le domaine .app est déjà en HTTPS obligatoire chez les navigateurs).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];
// Toutes les pages SAUF l'Activity (`/discord/activity` et ses sous-chemins) : deux règles qui s'appliquent au même chemin ne
// se retirent pas un en-tête, et `X-Frame-Options: DENY` de la règle globale accompagnait donc aussi l'Activity. La règle globale
// l'exclut : l'Activity n'a que son propre jeu d'en-têtes (CSP `frame-ancestors` limitée à discord.com et *.discordsays.com).
export const SECURITY_HEADERS_SOURCE = "/:path((?!discord/activity(?:/|$)).*)";
const discordActivityHeaders = [
  ...securityHeaders.filter((header) => header.key !== "X-Frame-Options" && header.key !== "Content-Security-Policy"),
  { key: "Content-Security-Policy", value: discordActivityCsp },
];

const nextConfig: NextConfig = {
  agentRules: false,
  // Le typage de "next build" tient dans 4 Go (Dockerfile, CI) : les fichiers de test, qui doublaient sa mémoire, en sont
  // exclus. Ils restent vérifiés par le job CI "typage" (tsc sur tsconfig.json).
  typescript: { tsconfigPath: "tsconfig.build.json" },
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
  async redirects() {
    return LEGACY_REDIRECTS.map((redirect) => ({ ...redirect, permanent: false }));
  },
  async headers() {
    return [
      { source: SECURITY_HEADERS_SOURCE, headers: securityHeaders },
      { source: "/discord/activity", headers: discordActivityHeaders },
      { source: "/discord/activity/:path*", headers: discordActivityHeaders },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.discordapp.com",
      },
      {
        protocol: "https",
        hostname: "cdn.akamai.steamstatic.com",
      },
      {
        protocol: "https",
        hostname: "images.igdb.com",
      },
      // Fix bug remonté (bannières GIF invisibles) — klipy.com est un
      // hébergeur de GIF possible pour une bannière de profil
      // (`User.bannerUrl`, URL externe arbitraire). N'empêche PAS le
      // blocage `Cross-Origin-Resource-Policy` que klipy.com pose déjà
      // sur ses réponses (hors de notre contrôle, voir
      // `BannerImage.tsx`) — ajouté par cohérence si une future feature a
      // besoin de charger un GIF klipy.com via `next/image`.
      {
        protocol: "https",
        hostname: "klipy.com",
      },
    ],
    // Infra (Sprint 5 suite, I1) — les covers IGDB/Steam se rechargeaient à
    // chaque visite : `next/image` sert déjà ces domaines via l'optimiseur
    // intégré (`remotePatterns` ci-dessus, en place depuis la 1ère PR), mais
    // sans `minimumCacheTTL` explicite l'optimiseur ne garde le fichier
    // optimisé en cache que quelques heures par défaut. Une cover IGDB/Steam
    // ne change quasiment jamais une fois résolue (même `igdbId`/`appid`
    // stable en base) — 30 jours de cache est un choix sûr, pas juste une
    // optimisation cosmétique.
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
};

export default nextConfig;
