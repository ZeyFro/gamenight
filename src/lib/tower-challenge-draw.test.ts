import { describe, expect, it } from "vitest";
import { TOWER_POPULAR_GAMES_CHALLENGES } from "./tower-challenge-popular-games-catalogue";
import { TOWER_CHALLENGE_GENRE_CATALOGUE } from "./tower-challenge-genre-catalogue";
import { TOWER_LEGACY_GENERIC_TITLES } from "./tower-challenge-legacy-titles";
import {
  allGenreCandidates,
  dedupeDrawCandidates,
  drawCandidateKey,
  excludePlayedCandidates,
  freeGameCandidates,
  freeGameLabelsFromOfferTitles,
  genreCandidates,
  isLegacyGenericTitle,
  matchCatalogueLabelForGame,
  normalizeDrawText,
  ownedGameCandidates,
} from "./tower-challenge-draw";

const cs2 = { id: "game-cs2", name: "Counter-Strike 2", steamAppId: 730 };
const uncatalogued = { id: "game-indie", name: "Un Jeu Indé Totalement Inconnu", steamAppId: null };

describe("tirage catalogue Tower — reconnaissance des jeux", () => {
  it("reconnaît un jeu par son appid Steam même quand le nom diffère (Melah, CS2 / Steam 730)", () => {
    expect(matchCatalogueLabelForGame(cs2)).toBe("CS2");
    expect(matchCatalogueLabelForGame({ name: "CS2", steamAppId: null })).toBe("CS2");
    expect(matchCatalogueLabelForGame({ name: "Counter Strike 2", steamAppId: null })).toBe("CS2");
    expect(matchCatalogueLabelForGame({ name: "League of Legends", steamAppId: null })).toBe("LoL");
    expect(matchCatalogueLabelForGame({ name: "Grand Theft Auto V", steamAppId: null })).toBe("GTA V");
  });

  it("ne reconnaît pas un jeu absent du catalogue", () => {
    expect(matchCatalogueLabelForGame(uncatalogued)).toBeNull();
  });

  it("ne propose que les défis du jeu réellement possédé", () => {
    const candidates = ownedGameCandidates([cs2]);
    expect(candidates.length).toBeGreaterThanOrEqual(20);
    expect(new Set(candidates.map((candidate) => (candidate.source === "GAME" ? candidate.label : "genre")))).toEqual(new Set(["CS2"]));
    expect(new Set(candidates.map((candidate) => (candidate.source === "GAME" ? candidate.gameId : null)))).toEqual(new Set(["game-cs2"]));
    const cs2Titles = new Set(TOWER_POPULAR_GAMES_CHALLENGES.filter((challenge) => challenge.game === "CS2").map((challenge) => challenge.title));
    for (const candidate of candidates) expect(cs2Titles.has(candidate.challenge.title)).toBe(true);
  });

  it("ne propose jamais un jeu payant que le joueur ne possède pas", () => {
    const owned = ownedGameCandidates([cs2]);
    const labels = new Set(owned.flatMap((candidate) => (candidate.source === "GAME" ? [candidate.label] : [])));
    for (const label of ["Valorant", "Elden Ring", "GTA V", "Terraria"]) expect(labels.has(label)).toBe(false);
  });

  it("n'accepte un jeu gratuit non possédé que s'il vient d'une offre gratuite en cours", () => {
    const labels = freeGameLabelsFromOfferTitles(["Counter-Strike 2", "Un jeu hors catalogue"]);
    expect(labels).toEqual(["CS2"]);
    const free = freeGameCandidates(labels);
    expect(new Set(free.flatMap((candidate) => (candidate.source === "GAME" ? [candidate.label] : [])))).toEqual(new Set(["CS2"]));
    expect(freeGameCandidates(freeGameLabelsFromOfferTitles(["Un jeu hors catalogue"]))).toEqual([]);
  });

  it("retient une offre gratuite en cours qui correspond à un jeu du catalogue", () => {
    expect(freeGameLabelsFromOfferTitles(["Grand Theft Auto V", "Un jeu hors catalogue"])).toEqual(["GTA V"]);
  });
});

describe("tirage catalogue Tower — repli sans jeu", () => {
  it("un joueur sans aucun jeu obtient un défi de genre « Un peu de tout », jamais une liste vide", () => {
    expect(ownedGameCandidates([])).toEqual([]);
    const fallback = allGenreCandidates();
    expect(fallback.length).toBe(TOWER_CHALLENGE_GENRE_CATALOGUE.length);
    expect(fallback.every((candidate) => candidate.source === "GENRE")).toBe(true);
  });

  it("un défi de genre n'impose aucun jeu précis (pas de gameId)", () => {
    for (const candidate of genreCandidates(["survie"])) {
      expect(candidate.source).toBe("GENRE");
      expect(candidate.source === "GENRE" ? candidate.challenge.exampleGames.length : 0).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("tirage catalogue Tower — doublons et anciens défis flous", () => {
  it("n'a aucun doublon de titre entre le catalogue par jeu et celui par genre", () => {
    const perGame = new Set(TOWER_POPULAR_GAMES_CHALLENGES.map((challenge) => normalizeDrawText(challenge.title)));
    const genre = new Set(TOWER_CHALLENGE_GENRE_CATALOGUE.map((challenge) => normalizeDrawText(challenge.title)));
    const overlap = [...perGame].filter((title) => genre.has(title));
    expect(overlap).toEqual([]);
  });

  it("ne retient aucun ancien défi générique flou, et expose leur liste", () => {
    expect(TOWER_LEGACY_GENERIC_TITLES.length).toBe(119);
    expect(isLegacyGenericTitle("La création de A à Z")).toBe(true);
    expect(isLegacyGenericTitle("Le guide touristique du chaos")).toBe(true);
    for (const candidate of [...allGenreCandidates(), ...ownedGameCandidates([cs2])]) {
      expect(isLegacyGenericTitle(candidate.challenge.title)).toBe(false);
    }
  });

  it("dédoublonne des candidats identiques et écarte les défis déjà joués", () => {
    const candidates = ownedGameCandidates([cs2]);
    expect(dedupeDrawCandidates([...candidates, ...candidates]).length).toBe(candidates.length);
    const cut = excludePlayedCandidates(candidates, [candidates[0].challenge.title]);
    expect(cut.length).toBe(candidates.length - 1);
    expect(new Set([...candidates, ...cut].map(drawCandidateKey)).size).toBe(candidates.length);
  });
});
