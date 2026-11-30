import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ findFirst: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { game: { findFirst: db.findFirst }, userGameRank: { upsert: db.upsert } } }));

import { importRanksForUser, isGameRankImportEnabled } from "@/lib/game-rank-import";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("C102 — import des rangs", () => {
  it("reste désactivé par défaut et exige la valeur exacte true", () => {
    vi.stubEnv("GAME_RANK_IMPORT_ENABLED", "True");
    expect(isGameRankImportEnabled()).toBe(false);
    vi.stubEnv("GAME_RANK_IMPORT_ENABLED", "true");
    expect(isGameRankImportEnabled()).toBe(true);
  });

  it("importe deux files Riot avec réponses simulées et conserve la source", async () => {
    vi.stubEnv("GAME_RANK_IMPORT_ENABLED", "true");
    vi.stubEnv("RIOT_LOL_API_KEY", "test-riot-lol-key");
    vi.stubEnv("RIOT_TFT_API_KEY", "test-riot-tft-key");
    vi.stubEnv("RIOT_ROUTING_REGION", "europe");
    vi.stubEnv("RIOT_PLATFORM_REGION", "euw1");
    db.findFirst.mockResolvedValue({ id: "game-id" });
    db.upsert.mockResolvedValue({});
    const fixtures = [
      { puuid: "puuid" }, { id: "summoner-id" },
      [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints: 75 }],
      [{ tier: "PLATINUM", rank: "IV", leaguePoints: 12 }],
    ];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(input).toBeDefined();
      return new Response(JSON.stringify(fixtures.shift()), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await importRanksForUser({ id: "user", riotId: "GameName#EUW", faceitNickname: null, hypixelUsername: null, steamId64: null });
    expect(result.imported).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(db.upsert).toHaveBeenCalledTimes(2);
    expect(db.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_gameId_provider: { userId: "user", gameId: "game-id", provider: "RIOT" } },
      create: expect.objectContaining({ userId: "user", rank: "GOLD", division: "II", points: 75 }),
    }));
    expect(String(fetchMock.mock.calls[0][0])).toContain("accounts/by-riot-id/GameName/EUW");
  });

  it("utilise les données déclarées comme repli quand la clé Riot est absente", async () => {
    vi.stubEnv("GAME_RANK_IMPORT_ENABLED", "true");
    db.findFirst.mockResolvedValue({ id: "game" });
    db.upsert.mockResolvedValue({});
    vi.stubGlobal("fetch", vi.fn());
    const result = await importRanksForUser({ id: "user", riotId: "Pseudo#EUW", faceitNickname: null, hypixelUsername: null, steamId64: null });
    expect(result.imported).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
  });
});
