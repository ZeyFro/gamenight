import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ groupBy: vi.fn(), findMany: vi.fn(), resolveCommunity: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { game: { findMany: mocks.findMany }, userGame: { groupBy: mocks.groupBy } } }));
vi.mock("@/lib/community-isolation", () => ({ resolveActiveCommunityId: mocks.resolveCommunity }));

import {
  crossplayLabel,
  filterChallengesPlayable,
  gamePlatformsSchema,
  isGamePlatformsEnabled,
  isPlayableByGroup,
  isPlayableOnPlayerPlatforms,
  listPopularGamesForFamily,
  platformFamily,
} from "@/lib/game-platforms";

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

describe("flag", () => {
  it("OFF par défaut, exactement `true`", () => {
    expect(isGamePlatformsEnabled()).toBe(false);
    vi.stubEnv("GAME_PLATFORMS_ENABLED", "yes");
    expect(isGamePlatformsEnabled()).toBe(false);
    vi.stubEnv("GAME_PLATFORMS_ENABLED", "true");
    expect(isGamePlatformsEnabled()).toBe(true);
  });
});

describe("familles et compatibilité", () => {
  it("regroupe les plateformes PC", () => {
    expect(["WINDOWS", "MACOS", "LINUX"].map(platformFamily)).toEqual(["PC", "PC", "PC"]);
    expect(platformFamily("ANDROID")).toBe("MOBILE");
    expect(platformFamily("XBOX")).toBe("XBOX");
  });
  it("jeu PlayStation seul : impossible pour un joueur Xbox+PC, possible pour un joueur PlayStation", () => {
    expect(isPlayableOnPlayerPlatforms(["PLAYSTATION"], ["XBOX", "WINDOWS"])).toBe(false);
    expect(isPlayableOnPlayerPlatforms(["PLAYSTATION"], ["PLAYSTATION"])).toBe(true);
  });
  it("Windows et Linux sont la même famille PC", () => {
    expect(isPlayableOnPlayerPlatforms(["WINDOWS"], ["LINUX"])).toBe(true);
  });
  it("inconnu d'un côté ou de l'autre : jamais exclu", () => {
    expect(isPlayableOnPlayerPlatforms([], ["XBOX"])).toBe(true);
    expect(isPlayableOnPlayerPlatforms(["PLAYSTATION"], [])).toBe(true);
  });
  it("le crossplay n'ouvre pas un jeu à une plateforme que le joueur n'a pas", () => {
    // Même un jeu crossplay reste possédé sur une plateforme précise.
    expect(isPlayableOnPlayerPlatforms(["PLAYSTATION"], ["XBOX"])).toBe(false);
  });
});

describe("défis jamais impossibles", () => {
  const platforms = new Map([["ps", ["PLAYSTATION"]], ["pc", ["WINDOWS"]]]);
  const candidates = [{ id: "a", gameId: null }, { id: "b", gameId: "ps" }, { id: "c", gameId: "pc" }, { id: "d", gameId: "inconnu" }];

  it("retire les défis dont le jeu est impossible pour le joueur", () => {
    const result = filterChallengesPlayable(candidates, platforms, (game) => isPlayableOnPlayerPlatforms(game, ["XBOX"]));
    expect(result.map((c) => c.id)).toEqual(["a", "d"]);
  });
  it("joueur PC : défis PC, sans jeu ou jeu sans plateforme connue", () => {
    const result = filterChallengesPlayable(candidates, platforms, (game) => isPlayableOnPlayerPlatforms(game, ["WINDOWS"]));
    expect(result.map((c) => c.id)).toEqual(["a", "c", "d"]);
  });
  it("équipe : au moins deux membres doivent pouvoir jouer", () => {
    expect(isPlayableByGroup(["PLAYSTATION"], [["PLAYSTATION"], ["XBOX"], ["WINDOWS"]])).toBe(false);
    expect(isPlayableByGroup(["PLAYSTATION"], [["PLAYSTATION"], ["PLAYSTATION"], ["WINDOWS"]])).toBe(true);
    expect(isPlayableByGroup(["PLAYSTATION"], [["XBOX"], []])).toBe(false);
  });
});

describe("saisie fiche jeu", () => {
  it("valide plateformes et crossplay", () => {
    expect(gamePlatformsSchema.parse({ gameId: "g", platforms: ["XBOX", "XBOX", "WINDOWS"], crossplay: "yes" }))
      .toEqual({ gameId: "g", platforms: ["XBOX", "WINDOWS"], crossplay: true });
    expect(gamePlatformsSchema.parse({ gameId: "g", platforms: [], crossplay: "" }).crossplay).toBeNull();
    expect(gamePlatformsSchema.safeParse({ gameId: "g", platforms: ["ATARI"], crossplay: "" }).success).toBe(false);
  });
  it("libellés crossplay", () => {
    expect(crossplayLabel(null)).toMatch(/inconnu/);
    expect(crossplayLabel(true)).toMatch(/Crossplay/);
    expect(crossplayLabel(false)).toMatch(/Pas de/);
  });
});

describe("jeux populaires par plateforme", () => {
  it("classe en base par possesseurs de la communauté, sans échantillon arbitraire", async () => {
    mocks.resolveCommunity.mockResolvedValue("community-1");
    mocks.groupBy.mockResolvedValue([
      { gameId: "rare", _count: { gameId: 2 } },
      { gameId: "populaire", _count: { gameId: 9 } },
    ]);
    mocks.findMany.mockResolvedValue([
      { id: "rare", name: "Rare", coverUrl: null, crossplay: null },
      { id: "populaire", name: "Populaire", coverUrl: null, crossplay: false },
    ]);

    const games = await listPopularGamesForFamily("viewer", "PC");

    expect(games.map((game) => game.id)).toEqual(["populaire", "rare"]);
    expect(games.map((game) => game.owners)).toEqual([9, 2]);
    const query = mocks.groupBy.mock.calls[0][0];
    expect(query.orderBy).toEqual({ _count: { gameId: "desc" } });
    expect(query.where).toMatchObject({
      owned: true,
      user: { memberships: { some: { communityId: "community-1", status: "ACTIVE" } } },
      game: { platforms: { hasSome: ["WINDOWS", "MACOS", "LINUX"] }, userGames: { none: { userId: "viewer", owned: true } } },
    });
    expect(query.take).toBeGreaterThanOrEqual(100);
  });

  it("respecte la limite demandée après tri", async () => {
    mocks.resolveCommunity.mockResolvedValue("community-1");
    mocks.groupBy.mockResolvedValue([
      { gameId: "a", _count: { gameId: 3 } },
      { gameId: "b", _count: { gameId: 3 } },
      { gameId: "c", _count: { gameId: 1 } },
    ]);
    mocks.findMany.mockResolvedValue([
      { id: "c", name: "Charlie", coverUrl: null, crossplay: null },
      { id: "b", name: "Bravo", coverUrl: null, crossplay: null },
      { id: "a", name: "Alpha", coverUrl: null, crossplay: null },
    ]);

    const games = await listPopularGamesForFamily("viewer", "XBOX", 2);

    expect(games.map((game) => game.name)).toEqual(["Alpha", "Bravo"]);
  });

  it("aucune communauté active : aucun résultat et aucune lecture", async () => {
    mocks.resolveCommunity.mockResolvedValue(null);

    expect(await listPopularGamesForFamily("viewer", "PC")).toEqual([]);
    expect(mocks.groupBy).not.toHaveBeenCalled();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
});
