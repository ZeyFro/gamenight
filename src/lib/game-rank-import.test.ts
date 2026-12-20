import { afterEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ findFirst: vi.fn(), upsert: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { game: { findFirst: db.findFirst }, userGameRank: { upsert: db.upsert } } }));

import { importRanksForUser, isGameRankImportEnabled, hypixelPackageLabel } from "@/lib/game-rank-import";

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

    const result = await importRanksForUser({ id: "user", riotId: "GameName#EUW", faceitNickname: null, hypixelUsername: null, steamId64: null, steamPlayXpEnabled: false });
    expect(result.imported).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(db.upsert).toHaveBeenCalledTimes(2);
    expect(db.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_gameCode_provider: { userId: "user", gameCode: "league", provider: "RIOT" } },
      create: expect.objectContaining({ userId: "user", gameCode: "league", rank: "GOLD", division: "II", points: 75 }),
    }));
    expect(String(fetchMock.mock.calls[0][0])).toContain("accounts/by-riot-id/GameName/EUW");
  });

  it("utilise les données déclarées comme repli quand la clé Riot est absente", async () => {
    vi.stubEnv("GAME_RANK_IMPORT_ENABLED", "true");
    db.findFirst.mockResolvedValue({ id: "game" });
    db.upsert.mockResolvedValue({});
    vi.stubGlobal("fetch", vi.fn());
    const result = await importRanksForUser({ id: "user", riotId: "Pseudo#EUW", faceitNickname: null, hypixelUsername: null, steamId64: null, steamPlayXpEnabled: false });
    expect(result.imported).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("importe FACEIT, Hypixel et le niveau Steam à partir de réponses simulées", async () => {
    vi.stubEnv("GAME_RANK_IMPORT_ENABLED", "true");
    vi.stubEnv("FACEIT_API_KEY", "test-faceit-key");
    vi.stubEnv("HYPIXEL_API_KEY", "test-hypixel-key");
    vi.stubEnv("STEAM_API_KEY", "test-steam-key");
    db.findFirst.mockResolvedValue({ id: "game-id" });
    db.upsert.mockResolvedValue({});
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes("open.faceit.com")
        ? { player_id: "faceit-id", games: { cs2: { skill_level: 8, faceit_elo: 1720 } } }
        : url.includes("minecraftservices.com")
          ? { id: "hypixel-uuid" }
          : url.includes("api.hypixel.net")
            ? { player: { rank: "VIP_PLUS" } }
            : { response: { player_level: 20 } };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await importRanksForUser({ id: "user", riotId: null, faceitNickname: "faceit-player", hypixelUsername: "hypixel-player", steamId64: "76561198000000000", steamPlayXpEnabled: true });
    expect(result.imported).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(db.upsert).toHaveBeenCalledTimes(3);
    expect(db.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ gameCode: "cs2", provider: "FACEIT", rank: "FACEIT 8", points: 1720 }) }));
    expect(db.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ gameCode: "hypixel", provider: "HYPIXEL", rank: "VIP_PLUS" }) }));
    expect(db.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ gameCode: "steam", provider: "STEAM", rank: "Niveau Steam 20", points: 20 }) }));
  });

  it("préserve les rangs importés si le fournisseur retourne une erreur", async () => {
    vi.stubEnv("GAME_RANK_IMPORT_ENABLED", "true");
    vi.stubEnv("RIOT_LOL_API_KEY", "test-riot-lol-key");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const result = await importRanksForUser({ id: "user", riotId: "Pseudo#EUW", faceitNickname: null, hypixelUsername: null, steamId64: null, steamPlayXpEnabled: false });
    expect(result.imported).toBe(0);
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("choisit la file TFT classée, pas le Double Up", async () => {
    vi.stubEnv("GAME_RANK_IMPORT_ENABLED", "true");
    vi.stubEnv("RIOT_LOL_API_KEY", "test-riot-lol-key");
    vi.stubEnv("RIOT_TFT_API_KEY", "test-riot-tft-key");
    db.findFirst.mockResolvedValue({ id: "game-id" });
    db.upsert.mockResolvedValue({});
    const fixtures = [
      { puuid: "puuid" },
      { id: "summoner-id" },
      [],
      [
        { queueType: "RANKED_TFT_DOUBLE_UP", tier: "IRON", rank: "IV", leaguePoints: 1 },
        { queueType: "RANKED_TFT", tier: "DIAMOND", rank: "III", leaguePoints: 44 },
      ],
    ];
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(fixtures.shift() ?? []), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await importRanksForUser({ id: "user", riotId: "GameName#EUW", faceitNickname: null, hypixelUsername: null, steamId64: null, steamPlayXpEnabled: false });
    expect(result.imported).toBe(1);
    expect(db.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ gameCode: "tft", rank: "DIAMOND", division: "III", points: 44 }),
    }));
  });

  it("garde le rang League of Legends quand seule l'API TFT échoue", async () => {
    vi.stubEnv("GAME_RANK_IMPORT_ENABLED", "true");
    vi.stubEnv("RIOT_LOL_API_KEY", "test-riot-lol-key");
    vi.stubEnv("RIOT_TFT_API_KEY", "test-riot-tft-key");
    db.findFirst.mockResolvedValue({ id: "game-id" });
    db.upsert.mockResolvedValue({});
    const fixtures = [
      { puuid: "puuid" },
      { id: "summoner-id" },
      [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints: 75 }],
    ];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/tft/league/")) return new Response("{}", { status: 503 });
      return new Response(JSON.stringify(fixtures.shift() ?? []), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await importRanksForUser({ id: "user", riotId: "GameName#EUW", faceitNickname: null, hypixelUsername: null, steamId64: null, steamPlayXpEnabled: false });
    expect(result.imported).toBe(1);
    expect(db.upsert).toHaveBeenCalledTimes(1);
    expect(db.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ gameCode: "league", rank: "GOLD" }),
    }));
  });

  it("affiche MVP++ d'après monthlyPackageRank au lieu de l'ancien MVP+", () => {
    expect(hypixelPackageLabel("SUPERSTAR")).toBe("MVP++");
    expect(hypixelPackageLabel("MVP_PLUS")).toBe("MVP_PLUS");
    expect(hypixelPackageLabel("NONE")).toBeUndefined();
    expect(hypixelPackageLabel(undefined)).toBeUndefined();
  });

  it("importe MVP++ depuis monthlyPackageRank quand newPackageRank est périmé", async () => {
    vi.stubEnv("GAME_RANK_IMPORT_ENABLED", "true");
    vi.stubEnv("HYPIXEL_API_KEY", "test-hypixel-key");
    db.findFirst.mockResolvedValue({ id: "game-id" });
    db.upsert.mockResolvedValue({});
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes("minecraftservices.com")
        ? { id: "hypixel-uuid" }
        : { player: { newPackageRank: "MVP_PLUS", monthlyPackageRank: "SUPERSTAR" } };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    vi.stubEnv("STEAM_API_KEY", "test-steam-key");
    const result = await importRanksForUser({ id: "user", riotId: null, faceitNickname: null, hypixelUsername: "hypixel-player", steamId64: "76561198000000000", steamPlayXpEnabled: false });
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("steampowered.com"))).toBe(false);
    expect(result.imported).toBe(1);
    expect(db.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ gameCode: "hypixel", rank: "MVP++" }),
    }));
  });
});
