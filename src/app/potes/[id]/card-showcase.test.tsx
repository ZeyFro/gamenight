import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// #1193 : l'avatar et la vitrine de cartes choisis à l'atelier se voient sur la fiche vue par un ami.
const mocks = vi.hoisted(() => ({ access: vi.fn(), cards: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: "viewer" }) }));
vi.mock("@/lib/community-isolation", () => ({ getPoteAccess: mocks.access }));
vi.mock("@/lib/tcg/screen-reads", () => ({ readProfileCards: mocks.cards }));
vi.mock("@/lib/community-stats", () => ({ writeCommunityIdForUser: async () => "community" }));
vi.mock("@/lib/xp-shop", () => ({ getEquippedShopItems: async () => ({ TITLE: null, FRAME: null, COLOR: null }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: async () => ({ id: "friend", discordName: "Pote", discordAvatar: null, color: "#ffffff", xpTotal: 0, xpLifetime: 0, steamId64: null, inputDevices: [], availablePlatforms: [], microphoneAvailable: false }) }, userPcConfig: { findUnique: async () => null } } }));
vi.mock("@/lib/member-stats", () => ({ getMemberStatsForViewer: async () => ({}), projectUserProgress: (user: unknown) => user }));
vi.mock("@/lib/profile-customization", () => ({ loadProfilePresentation: async () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/potes/friend", redirect: () => { throw Error("REDIRECT"); }, notFound: () => { throw Error("NOT_FOUND"); } }));
vi.mock("@/components/RankAvatar", () => ({ RankAvatar: () => null }));
vi.mock("@/components/PoteTabs", () => ({ PoteTabs: () => null }));
vi.mock("@/components/potes/StrangerPoteCard", () => ({ StrangerPoteCard: () => null }));
vi.mock("@/components/cartes/TcgCard", () => ({ TcgCard: ({ card }: { card: { name: string } }) => <b>{card.name}</b> }));
import PoteLayout from "./layout";

const render = async () => renderToStaticMarkup(await PoteLayout({ children: null, params: Promise.resolve({ id: "friend" }) }));
const card = (name: string) => ({ cardId: name, name });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.access.mockResolvedValue("friend");
  vi.stubEnv("TCG_ENABLED", "true");
  vi.stubEnv("TCG_USAGES_ENABLED", "true");
  mocks.cards.mockResolvedValue({ avatar: card("Carte avatar"), showcase: [card("Carte vitrine")] });
});

describe("fiche d'un pote : avatar et vitrine de cartes", () => {
  it("un ami les voit", async () => {
    const html = await render();
    expect(mocks.cards).toHaveBeenCalledWith({ userId: "viewer", communityId: "community" }, "friend");
    expect(html).toContain("Carte avatar");
    expect(html).toContain("Carte vitrine");
  });

  it("éteint : rien n’est lu ni affiché", async () => {
    vi.stubEnv("TCG_USAGES_ENABLED", "false");
    expect(await render()).not.toContain("Cartes mises en avant");
    expect(mocks.cards).not.toHaveBeenCalled();
  });

  it.each(["none", "stranger"])("accès « %s » : les cartes ne sont pas lues", async (access) => {
    mocks.access.mockResolvedValue(access);
    await render().catch(() => {});
    expect(mocks.cards).not.toHaveBeenCalled();
  });
});
