import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * C050 : les distinctions de saison The Tower s'affichent aussi sur SON PROPRE profil (`/profil`), lues pour
 * soi-même (lecteur = membre) : titre et cadre valables, puis badges à vie. Rien sans distinction.
 */
const mocks = vi.hoisted(() => ({ honours: vi.fn() }));
vi.mock("@/lib/current-user", () => ({
  getCurrentUser: async () => ({
    id: "me", discordName: "Moi", discordAvatar: null, color: "#ffffff", xpTotal: 120, xpLifetime: 120, streakCount: 0, bannerUrl: null,
    createdAt: new Date("2026-01-01T00:00:00Z"), steamId64: null, lastPlayedGame: null, lastPlayedAt: null,
  }),
}));
vi.mock("@/lib/community-stats", () => ({ writeCommunityIdForUser: async () => "community" }));
vi.mock("@/lib/xp-shop", () => ({ getEquippedShopItems: async () => ({ TITLE: null, FRAME: null, COLOR: null }) }));
vi.mock("@/lib/profile-stats", () => ({
  getProfileStats: async () => ({ sessionsParticipated: 0, libraryCount: 0, sessionsCreated: 0, superlativesWon: 0, streakCount: 0 }),
  getGlobalRank: async () => ({ position: 1, total: 1 }),
}));
vi.mock("@/lib/booster-profile", () => ({ loadViewerBoosterState: async () => ({ kind: "DISABLED" }) }));
vi.mock("@/lib/profile-customization", () => ({ loadProfilePresentation: async () => null }));
vi.mock("@/lib/tower-season-awards", () => ({ getTowerSeasonHonoursForProfile: mocks.honours }));
vi.mock("next/navigation", () => ({ usePathname: () => "/profil", redirect: (url: string) => { throw Error(`REDIRECT:${url}`); } }));
vi.mock("@/components/RankAvatar", () => ({ RankAvatar: () => null }));
vi.mock("@/components/ProfilTabs", () => ({ ProfilTabs: () => null }));
vi.mock("@/components/ProfilHero", () => ({ ProfilHero: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/CopyProfileLinkButton", () => ({ CopyProfileLinkButton: () => null }));
vi.mock("@/components/app/XpProgress", () => ({ XpProgress: () => null }));
vi.mock("@/components/ui/ParallaxHeader", () => ({ ParallaxHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/magicui/shine-border", () => ({ ShineBorder: () => null }));
vi.mock("@/components/ui/CountUp", () => ({ CountUp: ({ value }: { value: number }) => <span>{value}</span> }));
import ProfilLayout from "./layout";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.honours.mockResolvedValue({ active: [], badges: [] });
});

describe("distinctions de saison sur son propre /profil", () => {
  it("n'affiche rien sans distinction, et lit ses propres distinctions (lecteur = membre)", async () => {
    const html = renderToStaticMarkup(await ProfilLayout({ children: null }));
    expect(html).not.toContain("Badges de saison The Tower");
    expect(mocks.honours).toHaveBeenCalledWith("me", "me");
  });

  it("affiche le titre valable et le badge à vie", async () => {
    mocks.honours.mockResolvedValue({
      active: [{ place: 1, seasonName: "S1 · 2026-2027", title: "Champion · S1 · 2026-2027", frameHex: "#f59e0b", frameColorName: "or", expiresAt: new Date("2027-06-30T22:00:00Z") }],
      badges: [{ place: 1, seasonName: "S1 · 2026-2027", seasonStartAt: new Date("2026-11-30T23:00:00Z"), emoji: "🥇", label: "Champion · S1 · 2026-2027" }],
    });
    const html = renderToStaticMarkup(await ProfilLayout({ children: null }));
    expect(html).toContain("Distinction Tower valable jusqu’à la fin de la saison suivante");
    expect(html).toContain("Badges de saison The Tower");
    expect(html.match(/Champion · S1 · 2026-2027/g)).toHaveLength(2);
  });

  it("garde le badge seul une fois le titre expiré", async () => {
    mocks.honours.mockResolvedValue({
      active: [],
      badges: [{ place: 3, seasonName: "S1 · 2026-2027", seasonStartAt: new Date("2026-11-30T23:00:00Z"), emoji: "🥉", label: "Podium · S1 · 2026-2027" }],
    });
    const html = renderToStaticMarkup(await ProfilLayout({ children: null }));
    expect(html).toContain("Podium · S1 · 2026-2027");
    expect(html).not.toContain("valable jusqu’à la fin de la saison suivante");
  });
});
