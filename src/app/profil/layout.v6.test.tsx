import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: "/profil", read: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: "me", discordName: "Moi", xpTotal: 0, xpLifetime: 7400, createdAt: new Date(0), streakCount: 0, bannerUrl: null, discordAvatar: null }) }));
vi.mock("@/lib/community-stats", () => ({ writeCommunityIdForUser: async () => { mocks.read(); return null; } }));
vi.mock("@/lib/profile-stats", () => ({ getProfileStats: async () => ({ sessionsParticipated: 0, libraryCount: 0, sessionsCreated: 0, superlativesWon: 0, streakCount: 0 }), getGlobalRank: async () => ({ position: 1, total: 1 }) }));
vi.mock("@/lib/booster-profile", () => ({ loadViewerBoosterState: async () => ({ kind: "DISABLED" }) }));
vi.mock("@/lib/profile-customization", () => ({ loadProfilePresentation: async () => null }));
vi.mock("@/lib/tower-season-awards", () => ({ getTowerSeasonHonoursForProfile: async () => ({ active: [], badges: [] }) }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname, redirect: vi.fn() }));
vi.mock("next/image", () => ({ default: () => null }));
import Loading from "./loading";
import ProfilLayout from "./layout";

const layout = async () => renderToStaticMarkup(await ProfilLayout({ children: <p>PAGE</p> }));

beforeEach(() => { vi.clearAllMocks(); mocks.pathname = "/profil"; vi.stubEnv("NEW_DESIGN_ENABLED", "true"); vi.stubEnv("V6_ENABLED", "true"); vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true"); });
afterEach(() => vi.unstubAllEnvs());

describe("cadre du profil", () => {
  it.each(["/profil", "/profil/boutique"])("allumé, %s : la page seule, sans en-tête, sans onglets ni lecture", async (pathname) => {
    mocks.pathname = pathname;
    expect(await layout()).toBe("<p>PAGE</p>");
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("allumé, sous-page : retour, grade, onglets et contenu dans une page V6", async () => {
    mocks.pathname = "/profil/badges";
    const html = await layout();
    expect(html).toMatch(/^<div class="v6-page">/);
    for (const text of ["← Aperçu du profil", "Moi", "Or", 'aria-label="Onglets du profil"', "PAGE"]) expect(html).toContain(text);
    expect(html).not.toContain("gn-identity");
    expect(html).toContain("/profil/boutique");
    expect(html).not.toContain("/profil/personnalisation");
  });

  it("éteint : l'en-tête actuel, inchangé", async () => {
    vi.stubEnv("V6_ENABLED", "false");
    const html = await layout();
    for (const text of ["gn-profile-shell", "Ma config PC", "Rang global", "Soirées jouées", "PAGE"]) expect(html).toContain(text);
    expect(html).not.toContain("v6-");
    expect(renderToStaticMarkup(<Loading />)).not.toContain("v6-");
  });

  it("allumé : l'attente n'annonce une page entière que sur les écrans complets", () => {
    for (const pathname of ["/profil", "/profil/boutique"]) { mocks.pathname = pathname; expect(renderToStaticMarkup(<Loading />)).toContain("v6-page"); }
    mocks.pathname = "/profil/badges";
    expect(renderToStaticMarkup(<Loading />)).not.toContain("v6-page");
  });
});
