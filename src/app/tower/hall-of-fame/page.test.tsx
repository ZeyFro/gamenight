import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ hall: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/community-isolation", () => ({ resolveActiveCommunityId: async () => "community" }));
vi.mock("@/lib/tower-season-awards", () => ({ getTowerHallOfFame: mocks.hall }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw Error("NOT_FOUND"); },
  redirect: (url: string) => { throw Error(`REDIRECT:${url}`); },
}));
import TowerHallOfFamePage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
  vi.stubEnv("TOWER_SEASON_AWARDS_ENABLED", "true");
  mocks.user.mockResolvedValue({ id: "me" });
});
afterEach(() => vi.unstubAllEnvs());

describe("/tower/hall-of-fame", () => {
  it.each([["TOWER_SEASON_AWARDS_ENABLED", "false"], ["TOWER_CHALLENGES_ENABLED", ""]])("introuvable quand %s n'est pas exactement true, sans rien lire", async (name, value) => {
    vi.stubEnv(name, value);
    await expect(TowerHallOfFamePage()).rejects.toThrow("NOT_FOUND");
    expect(mocks.hall).not.toHaveBeenCalled();
  });

  it("affiche chaque saison, la place, les ex æquo et le classement figé", async () => {
    mocks.hall.mockResolvedValue({
      status: "HALL",
      seasons: [{
        seasonStartAt: new Date("2026-11-30T23:00:00Z"), seasonName: "S1 · 2026-2027",
        entries: [
          { place: 1, displayName: "alpha", floors: 6, difficultWins: 2, emoji: "🥇", exAequo: false },
          { place: 2, displayName: "bravo", floors: 4, difficultWins: 1, emoji: "🥈", exAequo: true },
          { place: 2, displayName: "charlie", floors: 4, difficultWins: 1, emoji: "🥈", exAequo: true },
        ],
      }],
    });
    const html = renderToStaticMarkup(await TowerHallOfFamePage());
    expect(mocks.hall).toHaveBeenCalledWith({ userId: "me", communityId: "community" });
    expect(html).toContain("S1 · 2026-2027");
    expect(html).toContain("1. alpha");
    expect(html).toContain("6 étage(s) · 2 défi(s) difficile(s)");
    expect(html.match(/ex æquo/g)).toHaveLength(2);
    // A16 : plus aucun anglicisme dans les titres visibles.
    expect(html).toContain("Panthéon");
    expect(html).not.toContain("Hall of Fame");
  });

  it("annonce l'absence de podium, et l'indisponibilité hors communauté", async () => {
    mocks.hall.mockResolvedValue({ status: "HALL", seasons: [] });
    expect(renderToStaticMarkup(await TowerHallOfFamePage())).toContain("Aucun podium n’a encore été attribué");
    mocks.hall.mockResolvedValue({ status: "UNAVAILABLE" });
    expect(renderToStaticMarkup(await TowerHallOfFamePage())).toContain("pas disponible");
  });
});
