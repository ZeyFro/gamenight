import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** `/profil` : sous le niveau 5, le propriétaire voit lui aussi l'image fixe et l'adresse d'origine ne sort pas du serveur. */
const GIF = "https://static.klipy.com/anime.gif";
const mocks = vi.hoisted(() => ({ xpLifetime: 0, bannerProps: vi.fn() }));
vi.mock("@/lib/current-user", () => ({
  getCurrentUser: async () => ({
    id: "me", discordName: "Moi", discordAvatar: null, color: "#ffffff", xpTotal: 0, xpLifetime: mocks.xpLifetime, streakCount: 0,
    bannerUrl: GIF, createdAt: new Date("2026-01-01T00:00:00Z"), steamId64: null, lastPlayedGame: null, lastPlayedAt: null,
  }),
}));
vi.mock("@/lib/community-stats", () => ({ writeCommunityIdForUser: async () => null }));
vi.mock("@/lib/profile-stats", () => ({
  getProfileStats: async () => ({ sessionsParticipated: 0, libraryCount: 0, sessionsCreated: 0, superlativesWon: 0, streakCount: 0 }),
  getGlobalRank: async () => ({ position: 1, total: 1 }),
}));
vi.mock("@/lib/booster-profile", () => ({ loadViewerBoosterState: async () => ({ kind: "DISABLED" }) }));
vi.mock("@/lib/profile-customization", () => ({ loadProfilePresentation: async () => null }));
vi.mock("@/lib/tower-season-awards", () => ({ getTowerSeasonHonoursForProfile: async () => ({ active: [], badges: [] }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/profil", redirect: (url: string) => { throw Error(`REDIRECT:${url}`); } }));
vi.mock("@/components/RankAvatar", () => ({ RankAvatar: () => null }));
vi.mock("@/components/ProfilTabs", () => ({ ProfilTabs: () => null }));
vi.mock("@/components/ProfilHero", () => ({ ProfilHero: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/CopyProfileLinkButton", () => ({ CopyProfileLinkButton: () => null }));
vi.mock("@/components/app/XpProgress", () => ({ XpProgress: () => null }));
vi.mock("@/components/ui/ParallaxHeader", () => ({ ParallaxHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/magicui/shine-border", () => ({ ShineBorder: () => null }));
vi.mock("@/components/ui/CountUp", () => ({ CountUp: ({ value }: { value: number }) => <span>{value}</span> }));
vi.mock("@/components/BannerImage", () => ({ BannerImage: (props: { url: string | null }) => { mocks.bannerProps(props.url); return <img src={props.url ?? undefined} alt="" />; } }));
import { xpForLevel } from "@/lib/xp";
import ProfilLayout from "./layout";

const render = async (level: number) => {
  mocks.xpLifetime = xpForLevel(level);
  return renderToStaticMarkup(await ProfilLayout({ children: null }));
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", "true");
  vi.stubEnv("AUTH_SECRET", "secret-de-test-assez-long-0123456789");
});
afterEach(() => vi.unstubAllEnvs());

describe("bannière de son propre profil", () => {
  it("niveau 4 : image fixe, adresse d'origine absente du HTML et des props", async () => {
    const html = await render(4);
    expect(html).toContain("/api/profile-banner/me?v=");
    expect(html).not.toContain("klipy");
    expect(mocks.bannerProps.mock.calls.flat().join()).not.toContain("klipy");
  });

  it("niveau 5, ou interrupteur éteint : adresse d'origine", async () => {
    expect(await render(5)).toContain(GIF);
    vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", "false");
    expect(await render(1)).toContain(GIF);
  });
});
