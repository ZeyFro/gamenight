import { readFileSync, readdirSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ screen: vi.fn(), user: vi.fn(), pity: vi.fn() }));
vi.mock("./reads", () => ({ getBoosterScreen: mocks.screen, getPityScreen: mocks.pity }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/components/cartes/BoosterRoom", () => ({ BoosterRoom: () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (path: string) => { throw new Error(`REDIRECT ${path}`); },
}));
import type { ReactElement } from "react";
import { V6CardsPage } from "@/components/v6/V6CardsPage";
import BoostersPage from "./page";

beforeEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); mocks.pity.mockResolvedValue({ state: "disabled" }); });

it("interrupteur éteint : la page n'existe pas", async () => {
  mocks.screen.mockResolvedValue({ state: "disabled" });
  await expect(BoostersPage()).rejects.toThrow("NOT_FOUND");
  expect(mocks.user).not.toHaveBeenCalled();
});

it.each(["signed_out", "not_member"])("%s : retour à l'accueil, comme les autres pages", async (state) => {
  mocks.screen.mockResolvedValue({ state });
  await expect(BoostersPage()).rejects.toThrow("REDIRECT /");
});

it("membre : la page s'affiche", async () => {
  mocks.screen.mockResolvedValue({ state: "ok", boosters: 0 });
  mocks.user.mockResolvedValue({ soundEnabled: false });
  await expect(BoostersPage()).resolves.toBeTruthy();
});

it("V6 : même cadre que l'Album ; éteinte, mise en page inchangée", async () => {
  mocks.screen.mockResolvedValue({ state: "ok", boosters: 0 });
  mocks.user.mockResolvedValue(null);
  vi.stubEnv("NEW_DESIGN_ENABLED", "true");
  expect(((await BoostersPage()) as ReactElement<{ className: string }>).props.className).toContain("max-w-5xl");
  vi.stubEnv("V6_ENABLED", "true");
  expect(((await BoostersPage()) as ReactElement).type).toBe(V6CardsPage);
});

it("l'animation n'est jamais importée avec la page, seulement au moment d'ouvrir", () => {
  const files = readdirSync("src/components/cartes").filter((name) => /\.tsx?$/.test(name) && !name.includes(".test."));
  const sources = files.map((name) => readFileSync(`src/components/cartes/${name}`, "utf8")).join("\n");
  expect(sources).not.toMatch(/from "[^"]*opening\//);
  expect(sources).toContain('import("./opening/BoosterOpening")');
});
