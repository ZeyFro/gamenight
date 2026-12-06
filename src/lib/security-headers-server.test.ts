import { describe, expect, it } from "vitest";
import nextConfig, { SECURITY_HEADERS_SOURCE } from "../../next.config";

/**
 * S06 — en-têtes de sécurité réellement servis.
 *
 * `csp-policy.test.ts` prouve la construction de la politique ; ce test-ci prouve
 * qu'elle est bien BRANCHÉE dans `next.config.ts` (le fichier qui décide de ce que
 * Vercel envoie), sur toutes les routes, avec les en-têtes compagnons.
 *
 * La preuve « en-têtes réellement reçus en Production » reste un relevé HTTP à faire :
 * ce test prouve la configuration servie par l'application, pas la réponse d'un CDN.
 */
type HeaderRule = { source: string; headers: { key: string; value: string }[] };

async function rules(): Promise<HeaderRule[]> {
  expect(typeof nextConfig.headers).toBe("function");
  return (await nextConfig.headers!()) as unknown as HeaderRule[];
}

function headerValue(rule: HeaderRule, key: string): string | undefined {
  return rule.headers.find((header) => header.key.toLowerCase() === key.toLowerCase())?.value;
}

describe("S06 — en-têtes servis par next.config", () => {
  it("toutes les routes reçoivent les en-têtes de sécurité obligatoires", async () => {
    const all = (await rules()).find((rule) => rule.source === SECURITY_HEADERS_SOURCE);
    expect(all).toBeDefined();
    expect(headerValue(all!, "X-Content-Type-Options")).toBe("nosniff");
    expect(headerValue(all!, "X-Frame-Options")).toBe("DENY");
    expect(headerValue(all!, "Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(headerValue(all!, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerValue(all!, "Permissions-Policy")).toContain("camera=()");
    expect(headerValue(all!, "Permissions-Policy")).toContain("microphone=()");
    expect(headerValue(all!, "Strict-Transport-Security")).toContain("max-age=63072000");
  });

  it("la CSP est bloquante (pas de Report-Only) et couvre script-src", async () => {
    const all = (await rules()).find((rule) => rule.source === SECURITY_HEADERS_SOURCE);
    const csp = headerValue(all!, "Content-Security-Policy");
    expect(csp).toBeTruthy();
    expect(csp).toContain("default-src");
    expect(csp).toContain("script-src");
    // Aucune règle Report-Only : ce serait un en-tête distinct, jamais un préfixe.
    expect(all!.headers.some((header) => header.key.toLowerCase() === "content-security-policy-report-only")).toBe(false);
  });

  it("l'Activité Discord est la seule route autorisée à être encadrée, par discord.com", async () => {
    const activity = (await rules()).filter((rule) => rule.source.startsWith("/discord/activity"));
    expect(activity.length).toBeGreaterThanOrEqual(2); // page + sous-routes
    for (const rule of activity) {
      const csp = headerValue(rule, "Content-Security-Policy");
      expect(csp).toContain("frame-ancestors https://discord.com https://*.discordsays.com");
      // X-Frame-Options interdirait l'iframe Discord : il doit être retiré sur ces routes uniquement.
      expect(headerValue(rule, "X-Frame-Options")).toBeUndefined();
      // Les autres protections restent présentes.
      expect(headerValue(rule, "X-Content-Type-Options")).toBe("nosniff");
    }
  });
});
