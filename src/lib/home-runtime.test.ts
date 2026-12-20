import { afterEach, expect, it, vi } from "vitest";
import { gameNightUrl } from "./discord-links";
import { isVercelPreview } from "./preview-safety";

afterEach(() => { vi.unstubAllEnvs(); });

it("construit les liens Discord sur le domaine maison configuré", () => {
  const env = { ...process.env, VERCEL_ENV: undefined, GAMENIGHT_PUBLIC_ORIGIN: "https://tour.example.org/" };
  expect(gameNightUrl("/joueurs", env)).toBe("https://tour.example.org/joueurs");
  for (const value of ["http://tour.example.org", "https://tour.example.org/path", "https://user@tour.example.org", ""]) {
    expect(gameNightUrl("/joueurs", { ...env, GAMENIGHT_PUBLIC_ORIGIN: value })).toBeNull();
  }
  expect(gameNightUrl("/joueurs", { ...env, VERCEL_ENV: "preview", VERCEL_URL: "preview.example.org" }))
    .toBe("https://preview.example.org/joueurs");
});

it("ne lève jamais la protection Preview et bloque un mode inconnu", () => {
  vi.stubEnv("VERCEL_ENV", undefined);
  for (const mode of ["isolated", "typo", ""]) {
    vi.stubEnv("GAMENIGHT_RUNTIME_MODE", mode);
    expect(isVercelPreview()).toBe(true);
  }
  vi.stubEnv("GAMENIGHT_RUNTIME_MODE", "primary");
  expect(isVercelPreview()).toBe(false);
  vi.stubEnv("VERCEL_ENV", "preview");
  expect(isVercelPreview()).toBe(true);
});
