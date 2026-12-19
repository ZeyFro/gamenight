import { describe, expect, it } from "vitest";
import { TOWER_CHALLENGE_GENRE_CATALOGUE } from "@/lib/tower-challenge-genre-catalogue";
import { isGenreChallengeEligible, selectEligibleGenreChallenges } from "@/lib/tower-genre-challenge-selection";

const survie = TOWER_CHALLENGE_GENRE_CATALOGUE.find(challenge => challenge.genre === "survie")!;

describe("isGenreChallengeEligible", () => {
  it("refuse un membre sans aucun jeu du genre et sans accès gratuit", () => {
    expect(isGenreChallengeEligible([{ name: "Jeu totalement inconnu" }], survie.exampleGames)).toBe(false);
    expect(isGenreChallengeEligible([], survie.exampleGames)).toBe(false);
  });

  it("accepte un membre qui possède un jeu listé en exemple du genre", () => {
    expect(isGenreChallengeEligible([{ name: survie.exampleGames[0] }], survie.exampleGames)).toBe(true);
  });

  it("accepte un membre via un jeu gratuit même s'il n'en est pas « propriétaire »", () => {
    expect(isGenreChallengeEligible([{ name: survie.exampleGames[1], free: true }], survie.exampleGames)).toBe(true);
  });

  it("compare sans tenir compte des accents ni de la casse", () => {
    const [example] = survie.exampleGames;
    expect(isGenreChallengeEligible([{ name: example.toUpperCase() }], survie.exampleGames)).toBe(true);
  });

  it("ignore un jeu non listé en exemple, même possédé", () => {
    expect(isGenreChallengeEligible([{ name: "Un jeu possédé mais hors du genre" }], survie.exampleGames)).toBe(false);
  });
});

describe("selectEligibleGenreChallenges", () => {
  it("ne renvoie aucun défi de survie pour un membre sans jeu de survie et sans accès gratuit", () => {
    const result = selectEligibleGenreChallenges([{ name: "Jeu totalement inconnu" }], TOWER_CHALLENGE_GENRE_CATALOGUE);
    expect(result.some(challenge => challenge.genre === "survie")).toBe(false);
  });

  it("renvoie les défis de survie pour un membre qui possède un jeu de survie", () => {
    const result = selectEligibleGenreChallenges([{ name: survie.exampleGames[0] }], TOWER_CHALLENGE_GENRE_CATALOGUE);
    const survieChallenges = result.filter(challenge => challenge.genre === "survie");
    expect(survieChallenges.length).toBeGreaterThanOrEqual(20);
  });

  it("renvoie les défis d'un genre pour un membre qui n'a accès qu'à un jeu gratuit de ce genre", () => {
    const result = selectEligibleGenreChallenges([{ name: survie.exampleGames[2], free: true }], TOWER_CHALLENGE_GENRE_CATALOGUE);
    expect(result.some(challenge => challenge.genre === "survie")).toBe(true);
  });

  it("ne renvoie aucun défi quand le membre n'a aucun jeu reconnu dans tout le catalogue", () => {
    const result = selectEligibleGenreChallenges([{ name: "Jeu fictif qui n'existe dans aucun genre" }], TOWER_CHALLENGE_GENRE_CATALOGUE);
    expect(result.length).toBe(0);
  });

  it("renvoie plusieurs genres quand le membre possède des jeux de plusieurs genres", () => {
    const fps = TOWER_CHALLENGE_GENRE_CATALOGUE.find(challenge => challenge.genre === "fps_competitif")!;
    const result = selectEligibleGenreChallenges(
      [{ name: survie.exampleGames[0] }, { name: fps.exampleGames[0] }],
      TOWER_CHALLENGE_GENRE_CATALOGUE,
    );
    expect(result.some(challenge => challenge.genre === "survie")).toBe(true);
    expect(result.some(challenge => challenge.genre === "fps_competitif")).toBe(true);
    expect(result.some(challenge => challenge.genre === "moba")).toBe(false);
  });
});
