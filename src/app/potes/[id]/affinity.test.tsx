import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  canView: vi.fn(),
  find: vi.fn(),
  presentation: vi.fn(),
  affinityEnabled: vi.fn(),
  loadAffinity: vi.fn(),
}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/community-isolation", () => ({
  canViewPote: mocks.canView,
  getPoteAccess: async (...args: unknown[]) => ((await mocks.canView(...args)) ? "friend" : "none"),
}));
vi.mock("@/lib/community-stats", () => ({ writeCommunityIdForUser: async () => "community" }));
vi.mock("@/lib/xp-shop", () => ({ getEquippedShopItems: async () => ({ TITLE: null, FRAME: null, COLOR: null }) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.find },
    userPcConfig: { findUnique: async () => null },
  },
}));
vi.mock("@/lib/member-stats", () => ({ getMemberStatsForViewer: async () => ({}), projectUserProgress: (user: unknown) => user }));
vi.mock("@/lib/profile-customization", () => ({ loadProfilePresentation: mocks.presentation }));
vi.mock("@/lib/pote-affinity", () => ({
  isPoteAffinityEnabled: mocks.affinityEnabled,
  loadPoteAffinity: mocks.loadAffinity,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/potes/friend",
  redirect: (url: string) => { throw Error(`REDIRECT:${url}`); },
  notFound: () => { throw Error("NOT_FOUND"); },
}));
vi.mock("@/components/RankAvatar", () => ({ RankAvatar: () => null }));
vi.mock("@/components/PoteTabs", () => ({ PoteTabs: () => null }));

import PoteLayout from "./layout";

const props = { children: null, params: Promise.resolve({ id: "friend" }) };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ id: "viewer" });
  mocks.canView.mockResolvedValue(true);
  mocks.presentation.mockResolvedValue(null);
  mocks.affinityEnabled.mockReturnValue(false);
  mocks.find.mockResolvedValue({
    id: "friend", discordName: "Pote", discordAvatar: null, color: "#ffffff", xpTotal: 0,
    steamId64: null, inputDevices: [], availablePlatforms: [], microphoneAvailable: false,
  });
});

describe("R09 — affinité entre potes sur le profil", () => {
  it("flag éteint : aucun calcul ni affichage d'affinité", async () => {
    const html = renderToStaticMarkup(await PoteLayout(props));
    expect(mocks.loadAffinity).not.toHaveBeenCalled();
    expect(html).not.toContain("Affinité entre potes");
    expect(html).not.toContain("% en commun");
  });

  it("flag allumé : affiche le pourcentage et la liste des jeux en commun, après le contrôle d'accès", async () => {
    mocks.affinityEnabled.mockReturnValue(true);
    mocks.loadAffinity.mockResolvedValue({
      percent: 33,
      commonGames: [{ id: "g2", name: "Valheim" }],
      commonCount: 1,
      totalCount: 3,
      viewerCount: 2,
      poteCount: 2,
    });
    const html = renderToStaticMarkup(await PoteLayout(props));
    expect(mocks.loadAffinity).toHaveBeenCalledWith("viewer", "friend");
    expect(mocks.canView.mock.invocationCallOrder[0]).toBeLessThan(mocks.loadAffinity.mock.invocationCallOrder[0]);
    expect(html).toContain("33 % en commun");
    expect(html).toContain("Valheim");
    expect(html).toContain("1 jeu en commun sur 3 jeux différents à vous deux (2 dans ta bibliothèque, 2 dans la sienne)");
  });

  it("flag allumé mais profil inaccessible : 404 sans calcul d'affinité", async () => {
    mocks.affinityEnabled.mockReturnValue(true);
    mocks.canView.mockResolvedValue(false);
    await expect(PoteLayout(props)).rejects.toThrow("NOT_FOUND");
    expect(mocks.loadAffinity).not.toHaveBeenCalled();
  });

  it("moins de 1 % mais au moins un jeu en commun : « < 1 % en commun » (HTML échappé)", async () => {
    mocks.affinityEnabled.mockReturnValue(true);
    mocks.loadAffinity.mockResolvedValue({
      percent: 0,
      commonGames: [{ id: "g2", name: "Valheim" }],
      commonCount: 1,
      totalCount: 251,
    });
    const html = renderToStaticMarkup(await PoteLayout(props));
    expect(html).toContain("&lt; 1 % en commun");
    expect(html).not.toContain(">0 % en commun");
  });

  it("aucun jeu en commun : 0 % et message clair", async () => {
    mocks.affinityEnabled.mockReturnValue(true);
    mocks.loadAffinity.mockResolvedValue({ percent: 0, commonGames: [], commonCount: 0, totalCount: 4 });
    const html = renderToStaticMarkup(await PoteLayout(props));
    expect(html).toContain("0 % en commun");
    expect(html).toContain("Aucun jeu en commun pour le moment.");
  });
});
