import { describe, expect, it } from "vitest";
import {
  POTE_DIRECTORY_MAX_PAGE,
  POTE_DIRECTORY_PAGE_SIZE,
  directoryPageCount,
  directorySkip,
  isPoteFavoritesEnabled,
  normalizeDirectoryPage,
} from "./pote-favorites-rules";

describe("drapeau POTE_FAVORITES_ENABLED", () => {
  it("n'est actif que pour la valeur exacte true", () => {
    expect(isPoteFavoritesEnabled({ POTE_FAVORITES_ENABLED: "true" })).toBe(true);
    for (const value of ["", "1", "TRUE", "yes", "false", undefined]) {
      expect(isPoteFavoritesEnabled({ POTE_FAVORITES_ENABLED: value })).toBe(false);
    }
  });
});

describe("pagination de la recherche de joueurs", () => {
  it("ramène toute valeur illisible, vide ou négative à la page 1", () => {
    for (const raw of [undefined, null, "", "abc", "0", "-3", 0, -1, Number.NaN]) {
      expect(normalizeDirectoryPage(raw)).toBe(1);
    }
  });

  it("lit une page valide et borne une page démesurée", () => {
    expect(normalizeDirectoryPage("2")).toBe(2);
    expect(normalizeDirectoryPage(7)).toBe(7);
    expect(normalizeDirectoryPage("999999")).toBe(POTE_DIRECTORY_MAX_PAGE);
  });

  it("calcule l'offset et le nombre de pages (au moins 1, même sans résultat)", () => {
    expect(directorySkip(1)).toBe(0);
    expect(directorySkip(3)).toBe(2 * POTE_DIRECTORY_PAGE_SIZE);
    expect(directoryPageCount(0)).toBe(1);
    expect(directoryPageCount(20)).toBe(1);
    expect(directoryPageCount(21)).toBe(2);
    // 5 644 membres : 283 pages de 20, jamais une seule liste de 5 644 lignes.
    expect(directoryPageCount(5644)).toBe(283);
  });
});
