import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Garde-fou : toute route `/api/*` (hors `cron` et `backfill`, couverts par
 * `cron-routes-auth.test.ts`) doit vérifier l'accès : session valide
 * (`getValidSession` / `auth()`) ou secret cron (`cron-auth`). Une route
 * publique doit être listée ici avec sa raison. Une nouvelle route copiée sans
 * contrôle serait ouverte à tous, invisible de tsc, lint et build.
 */

const ROOT = "src/app/api";
const COVERED_ELSEWHERE = new Set(["cron", "backfill"]);

/** Routes volontairement sans session ni cron-auth. */
const PUBLIC_EXCEPTIONS: Record<string, string> = {
  "auth/[...nextauth]": "handlers Auth.js (connexion Discord)",
  "csp-report": "appelée par les navigateurs sans session ; entrée bornée",
  "admin/force-relogin": "protégée par un secret Bearer DÉDIÉ (FORCE_RELOGIN_SECRET, jamais CRON_SECRET), pas par session",
  "discord/webhook-events":
    "webhook Discord : authentifiée par signature Ed25519 (discord-signature.ts), 503 sans clé publique, 401 si invalide",
  "discord/interactions":
    "interactions Discord (/gamenight setup) : authentifiée par signature Ed25519 (discord-signature.ts), 503 sans clé publique, 401 si invalide",
  "discord/activity/auth":
    "échange de code OAuth Discord de l'Activité : pas de session (un iframe Discord n'en a pas) ; même origine exigée (403), code borné, identifiants serveur, 503 si non configurée",
  "discord/activity/votes":
    "votes de l'Activité Discord : authentifiés par le jeton OAuth Discord (Bearer vérifié auprès de discord.com/api/users/@me), puis utilisateur lié, communauté active et adhésion ACTIVE exigés ; 404 si l'activité est désactivée, 401 sinon",
};

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name).replaceAll("\\", "/");
    if (d.isDirectory()) return walk(p);
    return d.name === "route.ts" ? [p] : [];
  });
}

function routes(): { file: string; name: string }[] {
  return walk(ROOT)
    .map((file) => ({
      file,
      name: file.slice(ROOT.length + 1, -"/route.ts".length),
    }))
    .filter(({ name }) => !COVERED_ELSEWHERE.has(name.split("/")[0]));
}

describe("routes /api hors cron et backfill", () => {
  const all = routes();

  it("en trouve au moins une", () => {
    expect(all.length).toBeGreaterThan(0);
  });

  it("les exceptions listées existent toujours", () => {
    const names = new Set(all.map((r) => r.name));
    for (const name of Object.keys(PUBLIC_EXCEPTIONS)) {
      expect(names.has(name), `exception obsolète : ${name}`).toBe(true);
    }
  });

  it.each(all.filter((r) => !(r.name in PUBLIC_EXCEPTIONS)))(
    "$name vérifie une session, le secret cron ou le jeton iCal dédié",
    ({ file, name }) => {
      const src = readFileSync(file, "utf8");
      // Ce bearer est une authentification : le helper revalide propriétaire,
      // communauté et invitations. Aucune autre route ne bénéficie de ce chemin.
      const calendarFeed = name === "calendrier/feed/[token]" &&
        /from ["']@\/lib\/calendar-feed["']/.test(src) && /\bawait readCalendarFeed\(token,/.test(src);
      const ok =
        /\b(?:getValidSession|auth)\(\)/.test(src) || /\b(?:getCurrentUser|requireAdmin)\(/.test(src) ||
        /\b(?:verifyCronRequest|checkCronAuth)\(/.test(src) || calendarFeed;
      expect(ok, `${file} ne vérifie aucun mécanisme d’authentification reconnu`).toBe(true);
    }
  );
});
