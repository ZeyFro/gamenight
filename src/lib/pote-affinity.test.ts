import { afterEach, describe, expect, it, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { userGame: { findMany } } }));

import { computePoteAffinity, isPoteAffinityEnabled, loadPoteAffinity } from "./pote-affinity";

afterEach(() => {
  vi.unstubAllEnvs();
  findMany.mockReset();
});

describe("R09 — affinité entre potes", () => {
  describe("POTE_AFFINITY_ENABLED", () => {
    it("est éteint par défaut, seule la valeur exacte `true` l'allume", () => {
      for (const value of [undefined, "", "false", "TRUE", "True", "1", "yes", " true", "true "]) {
        vi.stubEnv("POTE_AFFINITY_ENABLED", value as string);
        expect(isPoteAffinityEnabled(), String(value)).toBe(false);
      }
      vi.stubEnv("POTE_AFFINITY_ENABLED", "true");
      expect(isPoteAffinityEnabled()).toBe(true);
    });
  });

  describe("computePoteAffinity", () => {
    const game = (id: string, name: string) => ({ id, name });

    it("calcule le pourcentage sur l'union des deux bibliothèques et liste les jeux en commun", () => {
      const affinity = computePoteAffinity(
        [game("g1", "Valheim"), game("g2", "Palworld")],
        [game("g2", "Palworld"), game("g3", "Rust")]
      );
      expect(affinity).toEqual({
        percent: 33,
        commonGames: [game("g2", "Palworld")],
        commonCount: 1,
        totalCount: 3,
        viewerCount: 2,
        poteCount: 2,
      });
    });

    it("bibliothèques identiques : 100 % ; disjointes : 0 % et liste vide", () => {
      expect(computePoteAffinity([game("g1", "A")], [game("g1", "A")]).percent).toBe(100);
      expect(computePoteAffinity([game("g1", "A")], [game("g2", "B")])).toEqual({
        percent: 0,
        commonGames: [],
        commonCount: 0,
        totalCount: 2,
        viewerCount: 1,
        poteCount: 1,
      });
    });

    it("bibliothèques vides : 0 %, jamais de division par zéro", () => {
      expect(computePoteAffinity([], [])).toEqual({ percent: 0, commonGames: [], commonCount: 0, totalCount: 0, viewerCount: 0, poteCount: 0 });
    });

    it("compte comme /bibliotheque : fiche Steam et fiche IGDB d'un même jeu, ™ compris, ne font qu'un", () => {
      const affinity = computePoteAffinity(
        [{ id: "s", name: "Battlefield™ 6", steamAppId: 1 }, { id: "i", name: "Battlefield 6", igdbId: 2 }],
        [{ id: "i", name: "Battlefield 6", igdbId: 2 }]
      );
      expect(affinity).toMatchObject({ viewerCount: 1, poteCount: 1, commonCount: 1, totalCount: 1, percent: 100 });
    });

    it("trie les jeux en commun par nom et déduplique les entrées répétées", () => {
      const affinity = computePoteAffinity(
        [game("g1", "Valheim"), game("g1", "Valheim"), game("g2", "Among Us")],
        [game("g1", "Valheim"), game("g2", "Among Us")]
      );
      expect(affinity.commonGames.map((item) => item.name)).toEqual(["Among Us", "Valheim"]);
      expect(affinity.percent).toBe(100);
    });
  });

  describe("loadPoteAffinity", () => {
    it("ne lit que les jeux possédés des deux membres, puis calcule l'affinité", async () => {
      findMany
        .mockResolvedValueOnce([{ gameId: "g2", game: { name: "Palworld" } }, { gameId: "g1", game: { name: "Valheim" } }])
        .mockResolvedValueOnce([{ gameId: "g2", game: { name: "Palworld" } }]);
      const affinity = await loadPoteAffinity("viewer", "pote");
      expect(findMany).toHaveBeenCalledWith({
        where: { userId: "viewer", owned: true },
        select: { gameId: true, game: { select: { name: true, igdbId: true, steamAppId: true } } },
        orderBy: { game: { name: "asc" } },
      });
      expect(findMany).toHaveBeenCalledWith({
        where: { userId: "pote", owned: true },
        select: { gameId: true, game: { select: { name: true, igdbId: true, steamAppId: true } } },
        orderBy: { game: { name: "asc" } },
      });
      expect(affinity).toEqual({
        percent: 50,
        commonGames: [{ id: "g2", name: "Palworld" }],
        commonCount: 1,
        totalCount: 2,
        viewerCount: 2,
        poteCount: 1,
      });
    });
  });
});
