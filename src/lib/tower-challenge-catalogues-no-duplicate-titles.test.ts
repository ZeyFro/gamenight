// Volet 2.3 de la cascade de repli (bug Melah/CS2) : les catalogues #845 (jeu précis) et #846 (genre)
// ne doivent jamais proposer le même défi sous deux formes (même titre normalisé importé deux fois).
import { describe, expect, it } from "vitest";
import { TOWER_POPULAR_GAMES_CHALLENGES } from "@/lib/tower-challenge-popular-games-catalogue";
import { TOWER_CHALLENGE_GENRE_CATALOGUE } from "@/lib/tower-challenge-genre-catalogue";

function normalizeTitle(title: string): string {
  return title.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

describe("pas de doublon de titre entre le catalogue #845 (jeu précis) et #846 (genre)", () => {
  it("aucun titre normalisé n'apparaît dans les deux catalogues", () => {
    const popularTitles = new Set(TOWER_POPULAR_GAMES_CHALLENGES.map(challenge => normalizeTitle(challenge.title)));
    const duplicates = TOWER_CHALLENGE_GENRE_CATALOGUE
      .map(challenge => challenge.title)
      .filter(title => popularTitles.has(normalizeTitle(title)));
    expect(duplicates).toEqual([]);
  });
});
