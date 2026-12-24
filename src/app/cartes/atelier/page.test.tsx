import { renderToString } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ workshop: vi.fn(), boost: vi.fn(), profile: vi.fn() }));
vi.mock("../reads", () => ({ getWorkshopScreen: mocks.workshop, getXpBoostScreen: mocks.boost, getMyProfileCardsScreen: mocks.profile }));
vi.mock("../actions", () => ({}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ discordName: "Moi", discordAvatar: null }) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (path: string) => { throw new Error(`REDIRECT ${path}`); },
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
import WorkshopPage from "./page";

const empty = { state: "ok", scales: [], raritiesWithoutScale: ["MYTHIC", "SUMMIT"], recyclable: [], craft: [], missing: { total: 0, exclusive: 0, byRarity: [] } };
beforeEach(() => vi.clearAllMocks());

it("interrupteur éteint : la page n'existe pas", async () => {
  mocks.workshop.mockResolvedValue({ state: "disabled" });
  await expect(WorkshopPage()).rejects.toThrow("NOT_FOUND");
  expect(mocks.boost).not.toHaveBeenCalled();
});

it.each(["signed_out", "not_member"])("%s : retour à l'accueil", async (state) => {
  mocks.workshop.mockResolvedValue({ state });
  await expect(WorkshopPage()).rejects.toThrow("REDIRECT /");
});

it("usages éteints : ni boost, ni avatar, ni onglet Album ; fabrication et recyclage restent", async () => {
  vi.stubEnv("TCG_ENABLED", "true");
  vi.stubEnv("TCG_USAGES_ENABLED", "");
  mocks.workshop.mockResolvedValue(empty);
  mocks.boost.mockResolvedValue({ state: "disabled" });
  mocks.profile.mockResolvedValue({ state: "disabled" });
  const html = renderToString(await WorkshopPage());
  expect(html).toContain('id="fabriquer"');
  expect(html).toContain('id="recycler"');
  expect(html).toContain('href="/cartes"');
  for (const absent of ["#boost", "#profil", 'id="boost"', 'id="profil"', "/cartes/album"]) expect(html).not.toContain(absent);
  vi.unstubAllEnvs();
});

it("V6 : un seul outil affiché, choix des outils", async () => {
  for (const name of ["TCG_ENABLED", "NEW_DESIGN_ENABLED", "V6_ENABLED"]) vi.stubEnv(name, "true");
  mocks.workshop.mockResolvedValue(empty);
  mocks.boost.mockResolvedValue({ state: "disabled" });
  mocks.profile.mockResolvedValue({ state: "disabled" });
  const html = renderToString(await WorkshopPage());
  expect(html).toContain("v6-workshop");
  expect(html).toContain('id="fabriquer"');
  for (const absent of ['id="recycler"', "Ma vitrine"]) expect(html).not.toContain(absent);
  vi.unstubAllEnvs();
});
