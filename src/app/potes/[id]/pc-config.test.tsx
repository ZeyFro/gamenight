import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ user: vi.fn(), canView: vi.fn(), find: vi.fn(), findPcConfig: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/community-isolation", () => ({ canViewPote: mocks.canView, getPoteAccess: async (...args: unknown[]) => ((await mocks.canView(...args)) ? "friend" : "none") }));
vi.mock("@/lib/community-stats", () => ({ writeCommunityIdForUser: async () => "community" }));
vi.mock("@/lib/xp-shop", () => ({ getEquippedShopItems: async () => ({ TITLE: null, FRAME: null, COLOR: null }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.find }, userPcConfig: { findUnique: mocks.findPcConfig } } }));
vi.mock("@/lib/member-stats", () => ({ getMemberStatsForViewer: async () => ({}), projectUserProgress: (user: unknown) => user }));
vi.mock("next/navigation", () => ({ usePathname: () => "/potes/friend", redirect: (url: string) => { throw Error(`REDIRECT:${url}`); }, notFound: () => { throw Error("NOT_FOUND"); } }));
vi.mock("@/components/RankAvatar", () => ({ RankAvatar: () => null }));
vi.mock("@/components/PoteTabs", () => ({ PoteTabs: () => null }));
import PoteLayout from "./layout";
const props = { children: null, params: Promise.resolve({ id: "friend" }) };
beforeEach(() => {
  vi.clearAllMocks(); mocks.user.mockResolvedValue({ id: "viewer" }); mocks.canView.mockResolvedValue(true);
  mocks.find.mockResolvedValue({ id: "friend", discordName: "Pote", discordAvatar: null, color: "#ffffff", xpTotal: 0, xpLifetime: 0, steamId64: null, inputDevices: [], availablePlatforms: [], microphoneAvailable: null });
});

describe("config PC sur la fiche autorisée (point 8)", () => {
  it("affiche les champs renseignés après contrôle d'accès", async () => {
    mocks.findPcConfig.mockResolvedValue({ userId: "friend", cpu: "Intel i7-13700K", gpu: "RTX 4070", ram: null, peripherals: null });
    const html = renderToStaticMarkup(await PoteLayout(props));
    expect(html).toContain("Intel i7-13700K");
    expect(html).toContain("RTX 4070");
    expect(html).not.toContain("Écran");
    expect(mocks.findPcConfig).toHaveBeenCalledWith({ where: { userId: "friend" } });
  });

  it("n'affiche rien quand aucun champ n'est renseigné", async () => {
    mocks.findPcConfig.mockResolvedValue({ userId: "friend", cpu: null, gpu: null, ram: null, peripherals: null });
    const html = renderToStaticMarkup(await PoteLayout(props));
    expect(html).not.toContain("Config PC");
  });

  it("n'affiche rien quand la ligne n'existe pas", async () => {
    mocks.findPcConfig.mockResolvedValue(null);
    const html = renderToStaticMarkup(await PoteLayout(props));
    expect(html).not.toContain("Config PC");
  });

  it("profil inaccessible (masqué ou inexistant) : jamais lu, jamais affiché", async () => {
    mocks.canView.mockResolvedValue(false);
    await expect(PoteLayout(props)).rejects.toThrow("NOT_FOUND");
    expect(mocks.findPcConfig).not.toHaveBeenCalled();
  });
});
