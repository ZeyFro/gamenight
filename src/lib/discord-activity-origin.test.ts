import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import nextConfig, { SECURITY_HEADERS_SOURCE } from "../../next.config";
import { DISCORD_ACTIVITY_FRAME_ANCESTORS, isAllowedActivityOrigin } from "./discord-activity-origin";

const { pathToRegexp } = createRequire(import.meta.url)("next/dist/compiled/path-to-regexp") as { pathToRegexp: (source: string) => RegExp };
const APP = "https://gamenight.example";
const ID = "123456789012345678";

describe("origine d'un appel venu de l'Activity", () => {
  const ok = (origin: string | null | undefined, clientId: string | null | undefined = ID) => isAllowedActivityOrigin(origin, { appOrigin: APP, clientId });

  it("accepte l'application elle-même et le sous-domaine discordsays de CETTE application", () => {
    expect(ok(APP)).toBe(true);
    expect(ok(`https://${ID}.discordsays.com`)).toBe(true);
  });

  it.each([
    ["absent", null],
    ["vide", ""],
    ["http", `http://${ID}.discordsays.com`],
    ["autre application discordsays", "https://999999999999999999.discordsays.com"],
    ["sous-domaine imbriqué", `https://evil.${ID}.discordsays.com`],
    ["suffixe trompeur", `https://${ID}.discordsays.com.evil.com`],
    ["hôte étranger avec discordsays dans le chemin", "https://evil.com/.discordsays.com"],
    ["hôte étranger avec discordsays dans le nom", `https://evil-${ID}.discordsays.com`],
    ["discord.com seul (aucun appel d'API n'en vient)", "https://discord.com"],
    ["port", `https://${ID}.discordsays.com:8443`],
    ["chemin", `https://${ID}.discordsays.com/`],
    ["null littéral", "null"],
  ])("refuse : %s", (_label, origin) => {
    expect(ok(origin)).toBe(false);
  });

  it("sans identifiant d'application valide, seul l'hôte de l'application est accepté", () => {
    expect(ok(`https://${ID}.discordsays.com`, null)).toBe(false);
    expect(ok(`https://${ID}.discordsays.com`, "abc")).toBe(false);
    expect(ok(APP, null)).toBe(true);
  });
});

describe("encadrement (iframe) par chemin", () => {
  type Rule = { source: string; headers: { key: string; value: string }[] };
  const rules = async () => (await nextConfig.headers!()) as unknown as Rule[];
  const header = (rule: Rule, key: string) => rule.headers.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;
  const matching = async (path: string) => (await rules()).filter((rule) => pathToRegexp(rule.source).test(path));

  it("l'Activity et ses sous-chemins : CSP frame-ancestors limitée à discord.com et *.discordsays.com, aucun X-Frame-Options", async () => {
    for (const path of ["/discord/activity", "/discord/activity/x"]) {
      const hits = await matching(path);
      expect(hits.length).toBeGreaterThan(0);
      for (const rule of hits) {
        expect(header(rule, "X-Frame-Options")).toBeUndefined();
        const csp = header(rule, "Content-Security-Policy")!;
        expect(csp).toContain(`frame-ancestors ${DISCORD_ACTIVITY_FRAME_ANCESTORS}`);
        expect(csp).not.toMatch(/frame-ancestors[^;]*(\*\s|\*$|http:|'none')/);
        expect(DISCORD_ACTIVITY_FRAME_ANCESTORS).toBe("https://discord.com https://*.discordsays.com");
      }
    }
  });

  it("toute autre page (racine comprise) reste non encadrable : DENY et frame-ancestors 'none', et la règle de l'Activity ne s'y applique pas", async () => {
    for (const path of ["/", "/sessions", "/profil/parametres", "/admin", "/api/x", "/discord/activityx", "/discord/autre"]) {
      const hits = await matching(path);
      expect(hits.length, path).toBe(1);
      expect(hits[0].source).toBe(SECURITY_HEADERS_SOURCE);
      expect(header(hits[0], "X-Frame-Options")).toBe("DENY");
      expect(header(hits[0], "Content-Security-Policy")).toContain("frame-ancestors 'none'");
    }
  });
});
