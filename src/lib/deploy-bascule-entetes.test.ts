// @vitest-environment node
// La bascule (deploy/cloudflare/bascule.js) reconnaît l'application et le secours en lecture seule à ces en-têtes.
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

async function entetes(lectureSeule: string) {
  vi.resetModules();
  vi.stubEnv("READ_ONLY_MODE", lectureSeule);
  const regles = await (await import("../../next.config")).default.headers!();
  // Chaque règle (toutes les pages, puis l'Activity) porte la même signature.
  const listes = regles.map((r) => r.headers.map((h) => h.key).filter((k) => k.startsWith("x-gn-")).join(","));
  return [...new Set(listes)];
}

it("toute réponse de l'application est signée ; « lecture seule » seulement quand elle l'est", async () => {
  expect(await entetes("")).toEqual(["x-gn-app"]);
  expect(await entetes("true")).toEqual(["x-gn-app,x-gn-lecture-seule"]);
});
