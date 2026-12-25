import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ save: vi.fn(), effects: vi.fn(), limit: vi.fn(() => true), pathname: "/profil/boutique" }));
class Redirect extends Error {}
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Redirect(url); },
  notFound: () => { throw new Error("404"); },
  usePathname: () => mocks.pathname,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: "u" }) }));
vi.mock("@/lib/rate-limit", async (original) => ({ ...(await original<typeof import("@/lib/rate-limit")>()), checkRateLimit: mocks.limit }));
vi.mock("@/lib/community-stats", () => ({ writeCommunityIdForUser: async () => "c" }));
vi.mock("@/lib/profile-customization", () => ({ getCustomizationState: vi.fn(async () => null), saveCustomization: mocks.save, setEffectsPreference: mocks.effects }));
vi.mock("@/lib/tower-season-awards", () => ({ getTowerSeasonHonoursForProfile: async () => ({ badges: [], titles: [] }) }));
vi.mock("@/lib/xp-shop", async (original) => ({ ...(await original<typeof import("@/lib/xp-shop")>()), getShopState: async () => ({ balance: 5_000, ownedIds: new Set(), equipped: { TITLE: null, FRAME: null, COLOR: null } }) }));
vi.mock("@/lib/home-v5", () => ({ loadOwnIdentity: async () => ({}) }));
vi.mock("@/components/v6/V6Boutique", () => ({ V6Boutique: ({ status, view }: { status?: string; view?: string }) => <p>V6 {status} {view}</p> }));
vi.mock("./rotation-reads", () => ({ getWeeklyShopScreen: async () => ({ state: "disabled" }) }));
vi.mock("./rotation-actions", () => ({ buyShopOfferAction: vi.fn(), equipShopCosmeticAction: vi.fn(), unequipShopCosmeticAction: vi.fn() }));

import { V6ProfilFrame } from "@/components/v6/V6ProfilFrame";
import { saveCustomizationAction, setEffectsPreferenceAction } from "../personnalisation/actions";
import ProfileCustomizationPage from "../personnalisation/page";
import XpShopPage from "./page";

const v6 = (on: boolean) => { vi.stubEnv("NEW_DESIGN_ENABLED", "true"); vi.stubEnv("V6_ENABLED", on ? "true" : ""); };
const target = (call: Promise<unknown>) => call.then(() => "aucune redirection", (error: Error) => error.message);
const data = (...entries: [string, string][]) => { const form = new FormData(); for (const [key, value] of entries) form.append(key, value); return form; };

describe("boutique et personnalisation, V6 allumée ou éteinte", () => {
  beforeEach(() => {
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    vi.clearAllMocks();
    mocks.limit.mockReturnValue(true);
    mocks.save.mockResolvedValue("saved");
    mocks.effects.mockResolvedValue("saved");
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("la page change d'écran avec l'interrupteur, et transmet le résultat et la vue demandés", async () => {
    const page = async () => renderToStaticMarkup(await XpShopPage({ searchParams: Promise.resolve({ status: "purchased", vue: "moi" }) }));
    v6(false);
    expect(await page()).toContain("Boutique XP");
    v6(true);
    expect(await page()).toBe("<p>V6 purchased moi</p>");
  });

  it("/profil/personnalisation mène à « À moi » quand la V6 est allumée ; fermée, elle reste introuvable", async () => {
    const page = () => target(ProfileCustomizationPage({ searchParams: Promise.resolve({}) }));
    v6(true);
    expect(await page()).toBe("/profil/boutique?vue=moi");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "");
    expect(await page()).toBe("404");
  });

  it("`only` n'envoie qu'un choix ; sans lui, tout le formulaire est enregistré comme avant", async () => {
    v6(true);
    expect(await target(saveCustomizationAction(data(["only", "nameStyleId"], ["nameStyleId", "name-lagoon"], ["titleId", "ignoré"])))).toBe("/profil/boutique?status=saved");
    expect(mocks.save).toHaveBeenLastCalledWith("u", "c", { nameStyleId: "name-lagoon" });
    await target(saveCustomizationAction(data(["only", "showcase"], ["showcase", "b1"], ["showcase", "b2"])));
    expect(mocks.save).toHaveBeenLastCalledWith("u", "c", { showcaseBadgeIds: ["b1", "b2"] });
    v6(false);
    expect(await target(saveCustomizationAction(data(["nameStyleId", "name-lagoon"])))).toBe("/profil/personnalisation?status=saved");
    expect(mocks.save).toHaveBeenLastCalledWith("u", "c", {
      frameFxId: null, nameStyleId: "name-lagoon", nameFontId: null, titleId: null, cardThemeId: null, bannerFxId: null, effectId: null, entranceId: null, showcaseBadgeIds: [],
    });
  });

  it("`only` inconnu ou limite de débit : rien n'est écrit", async () => {
    v6(true);
    expect(await target(saveCustomizationAction(data(["only", "userId"], ["userId", "x"])))).toBe("/profil/boutique?status=invalid");
    mocks.limit.mockReturnValue(false);
    expect(await target(saveCustomizationAction(data(["only", "titleId"])))).toBe("/profil/boutique?status=busy");
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("la préférence d'effets revient sur la page qui l'a demandée", async () => {
    v6(true);
    expect(await target(setEffectsPreferenceAction(data(["effects", "on"])))).toBe("/profil/boutique?status=effects_saved");
    v6(false);
    expect(await target(setEffectsPreferenceAction(data()))).toBe("/profil/personnalisation?status=effects_saved");
  });

  it("seule la boutique quitte le cadre du profil", () => {
    const frame = () => renderToStaticMarkup(<V6ProfilFrame name="Joueuse" rank={{ name: "Or", colorClass: "" }} showAccount={false}>la page</V6ProfilFrame>);
    mocks.pathname = "/profil/boutique";
    expect(frame()).toBe("la page");
    mocks.pathname = "/profil/succes";
    expect(frame()).toContain("← Aperçu du profil");
  });
});
