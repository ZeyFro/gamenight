import { describe, expect, it } from "vitest";
import { matchPopularGamesCatalogueLabel } from "./tower-challenge-game-catalogue-resolution";

describe("résolution jeu catalogue #845 <-> jeu réel (bug Melah/CS2)", () => {
  it("matche CS2 par steamAppId même si le nom réel diffère du libellé court", () => {
    expect(matchPopularGamesCatalogueLabel({ name: "Counter-Strike 2", steamAppId: 730 })).toBe("CS2");
  });

  it("matche CS2 par nom normalisé (alias), même sans steamAppId", () => {
    expect(matchPopularGamesCatalogueLabel({ name: "Counter-Strike 2", steamAppId: null })).toBe("CS2");
    expect(matchPopularGamesCatalogueLabel({ name: "CS2", steamAppId: null })).toBe("CS2");
    expect(matchPopularGamesCatalogueLabel({ name: "Counter-Strike", steamAppId: null })).toBe("CS2");
  });

  it("ne matche rien pour un jeu absent des 25 du catalogue", () => {
    expect(matchPopularGamesCatalogueLabel({ name: "Un jeu quelconque", steamAppId: null })).toBeUndefined();
  });

  it("matche les autres jeux Steam de la liste par appid", () => {
    expect(matchPopularGamesCatalogueLabel({ name: "N'importe quoi", steamAppId: 570 })).toBe("Dota 2");
  });
});
