import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ state: vi.fn(), shopState: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: "u" }) }));
vi.mock("@/lib/community-stats", () => ({ writeCommunityIdForUser: async () => "c" }));
vi.mock("@/lib/profile-customization", () => ({ getCustomizationState: mocks.state }));
vi.mock("@/lib/tower-season-awards", () => ({ getTowerSeasonHonoursForProfile: async () => ({ badges: [], titles: [] }) }));
vi.mock("@/lib/xp-shop", async (original) => ({ ...(await original<typeof import("@/lib/xp-shop")>()), getShopState: mocks.shopState }));
vi.mock("@/components/UnsavedChangesHint", () => ({ UnsavedChangesHint: () => null }));
vi.mock("./actions", () => ({ saveCustomizationAction: "/x", setEffectsPreferenceAction: "/x" }));
vi.mock("../boutique/actions", () => ({ buyShopItemAction: "/x", equipShopItemAction: "/x" }));
vi.mock("../boutique/rotation-reads", () => ({ getWeeklyShopScreen: async () => ({ state: "disabled" }) }));
vi.mock("../boutique/rotation-actions", () => ({ buyShopOfferAction: vi.fn(), equipShopCosmeticAction: vi.fn(), unequipShopCosmeticAction: vi.fn() }));

import XpShopPage from "../boutique/page";
import ProfileCustomizationPage from "./page";

const searchParams = Promise.resolve({});
const customize = async (owned: string[], bannerFxId: string | null = null) => {
  mocks.state.mockResolvedValue({ customization: { bannerFxId, showcaseBadgeIds: [] }, owned: new Set(owned), boosterEligible: false, unlockedBadges: [], effectsEnabled: true });
  return renderToStaticMarkup(await ProfileCustomizationPage({ searchParams }));
};
const shop = async (owned: string[]) => {
  mocks.shopState.mockResolvedValue({ balance: 5_000, ownedIds: new Set(owned), equipped: { TITLE: null, FRAME: null, COLOR: null } });
  return renderToStaticMarkup(await XpShopPage({ searchParams }));
};

describe("bannières retirées de la vente", () => {
  beforeEach(() => { vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("personnalisation : aucune invitation à les acheter, la bannière de saison reste à gagner", async () => {
    const html = await customize([]);
    expect(html).not.toContain("Aurore boréale");
    expect(html).not.toContain("banner-nebula");
    expect(html).toContain("Saison accomplie");
    expect(html).toContain("Boutique XP : 450 XP"); // les autres articles restent proposés
  });

  it("personnalisation : le propriétaire la voit dans son menu, sélectionnée", async () => {
    const html = await customize(["banner-aurora"], "banner-aurora");
    expect(html).toMatch(/<option value="banner-aurora" selected="">Aurore boréale<\/option>/);
  });

  it("personnalisation : la récompense d'album n'est annoncée que si l'album est ouvert", async () => {
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("TCG_USAGES_ENABLED", "");
    expect(await customize([])).not.toContain("Maître de l&#x27;album");
    expect(await customize(["ptitle-album"])).toContain('<option value="ptitle-album">');
    vi.stubEnv("TCG_USAGES_ENABLED", "true");
    expect(await customize([])).toContain("Compléter à 100 %");
  });

  it("boutique permanente : absentes de la page, les autres types restent en vente", async () => {
    const html = await shop([]);
    expect(html).not.toMatch(/banner-(aurora|nebula|season)/);
    expect(html).not.toContain("Bannière animée");
    expect(html).toContain('value="fx-flames"');
  });
});
