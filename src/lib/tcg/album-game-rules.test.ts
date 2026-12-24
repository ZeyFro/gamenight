import { describe, expect, it } from "vitest";
import { boostersFill, buildAlbumGames, completeGameKeys, setCodesOfGame, sumAlbumGames, sumMissingExclusive, type CatalogueCount, type OwnedCount } from "./album-game-rules";

const row = (setCode: string, rarity: CatalogueCount["rarity"], count: number, game: string | null = null, missingExclusive = 0): CatalogueCount =>
  ({ setCode, rarity, count, game, missingExclusive, missingRegular: 0 });
const own = (setCode: string, rarity: OwnedCount["rarity"], active = true, game: string | null = null): OwnedCount => ({ setCode, rarity, active, game });

describe("album par jeu", () => {
  it("compte par jeu et par rareté, manquantes comprises", () => {
    const games = buildAlbumGames([row("b", "COMMON", 14, "Beta"), row("b", "RARE", 8, "Beta"), row("a", "EPIC", 3, "Alpha")], [own("b", "COMMON"), own("b", "RARE"), own("b", "RARE")]);
    expect(games.map((game) => game.name)).toEqual(["Alpha", "Beta"]);
    expect(games[0].completion).toEqual({ owned: 0, total: 3, missing: 3, percent: 0 });
    expect(games[1].completion).toEqual({ owned: 3, total: 22, missing: 19, percent: 13 });
    expect(games[1].byRarity).toEqual([{ rarity: "COMMON", owned: 1, total: 14, missing: 13, percent: 7 }, { rarity: "RARE", owned: 2, total: 8, missing: 6, percent: 25 }]);
    expect(sumAlbumGames(games)).toEqual({ owned: 3, total: 25, missing: 22, percent: 12 });
  });

  it("carte retirée mais possédée : hors décompte, jamais plus de 100 %", () => {
    const [game] = buildAlbumGames([row("a", "COMMON", 1, "Alpha")], [own("a", "COMMON"), own("a", "COMMON", false), own("a", "RARE", false)]);
    expect(game).toMatchObject({ completion: { owned: 1, total: 1, missing: 0, percent: 100 }, retiredOwned: 2 });
    const [gone] = buildAlbumGames([], [own("vieux", "RARE", false, "Vieux jeu")]);
    expect(gone).toMatchObject({ key: "vieux", name: "Vieux jeu", completion: { owned: 0, total: 0, missing: 0, percent: 0 }, byRarity: [], retiredOwned: 1 });
  });

  it("exclusives manquantes : comptées dans le total, additionnées par jeu et au total, jamais par rareté", () => {
    const games = buildAlbumGames([row("a", "COMMON", 2, "Alpha"), row("a", "EPIC", 3, "Alpha", 2), row("a", "RARE", 1, "Alpha", 1), row("b", "RARE", 1, "Beta", 1)], [own("a", "COMMON"), own("a", "COMMON"), own("a", "EPIC")]);
    expect(games.map(({ key, completion, missingExclusive }) => [key, completion, missingExclusive])).toEqual([
      ["a", { owned: 3, total: 6, missing: 3, percent: 50 }, 3], ["b", { owned: 0, total: 1, missing: 1, percent: 0 }, 1],
    ]);
    expect(sumMissingExclusive(games)).toBe(4);
    for (const rarity of games.flatMap((game) => game.byRarity)) expect(Object.keys(rarity).sort()).toEqual(["missing", "owned", "percent", "rarity", "total"]);
  });

  it("nom : le plus fréquent, sinon la clé ; cartes sans jeu regroupées", () => {
    const games = buildAlbumGames([row("a", "COMMON", 1, "Faute"), row("a", "RARE", 3, "Alpha"), row("b", "COMMON", 1), row("", "COMMON", 1), row("autres", "RARE", 1)], []);
    expect(games.map(({ key, name, completion }) => [key, name, completion.total])).toEqual([["a", "Alpha", 4], ["autres", "Autres cartes", 2], ["b", "b", 1]]);
    expect(setCodesOfGame("autres")).toEqual(["autres", ""]);
    expect(setCodesOfGame("a")).toEqual(["a"]);
  });

  it("un booster ne peut rien donner quand il ne manque que des exclusives, ou sans catalogue", () => {
    const fills = (catalogue: CatalogueCount[], owned: OwnedCount[] = []) => boostersFill(buildAlbumGames(catalogue, owned)[0]);
    expect(fills([row("a", "COMMON", 3, null, 1)])).toBe(true);
    expect(fills([row("a", "COMMON", 2, null, 2)])).toBe(false);
    expect(fills([], [own("vieux", "RARE", false)])).toBe(false);
  });

  it("aucun catalogue : liste vide", () => {
    expect(buildAlbumGames([], [])).toEqual([]);
    expect(sumAlbumGames([])).toEqual({ owned: 0, total: 0, missing: 0, percent: 0 });
  });
});

describe("jeux complets", () => {
  const row = (setCode: string, missingExclusive: number, missingRegular: number, rarity: CatalogueCount["rarity"] = "COMMON"): CatalogueCount =>
    ({ setCode, rarity, game: null, count: 3, missingExclusive, missingRegular });

  it("aucune carte manquante, exclusives comprises, sur toutes les lignes du jeu", () => {
    expect(completeGameKeys([
      row("plein", 0, 0), row("plein", 0, 0, "RARE"),
      row("exclusive", 0, 0), row("exclusive", 1, 0, "SUMMIT"),
      row("presque", 0, 1),
    ])).toEqual(["plein"]);
    expect(completeGameKeys([])).toEqual([]);
  });

  it("« Autres cartes » n'est pas un jeu", () => {
    expect(completeGameKeys([row("", 0, 0), row("autres", 0, 0)])).toEqual([]);
  });
});
