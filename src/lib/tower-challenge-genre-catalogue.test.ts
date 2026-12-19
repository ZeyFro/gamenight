import { describe, expect, it } from "vitest";
import { TOWER_CHALLENGE_GENRE_CATALOGUE, TOWER_CHALLENGE_GENRES } from "@/lib/tower-challenge-genre-catalogue";

/**
 * Fonction de validation réutilisable (demandée en mission) : refuse tout défi sans preuve explicite, sans genre
 * connu et sans exemple de jeu. Limite documentée : l'autre catalogue (jeux précis) n'existe pas encore sur `main`
 * au moment de cette mission (aucun fichier `tower-challenge-manual-catalogue.ts` sur la branche de départ) ; la
 * vérification croisée des titres avec ce futur catalogue reste à faire une fois les deux PR fusionnées.
 */
export function validateTowerChallengeShape(challenge: {
  genre?: string | null;
  title: string;
  objective?: string | null;
  proof?: string | null;
  exampleGames?: readonly string[] | null;
}): { ok: boolean; reason?: string } {
  if (!challenge.genre) return { ok: false, reason: "sans genre" };
  if (!challenge.exampleGames || challenge.exampleGames.length < 2) return { ok: false, reason: "sans jeu d'exemple" };
  if (!challenge.title.trim()) return { ok: false, reason: "sans titre" };
  if (!challenge.objective || !challenge.objective.trim() || !/[0-9]/.test(challenge.objective)) {
    return { ok: false, reason: "sans objectif chiffré" };
  }
  if (!challenge.proof || challenge.proof.trim().length < 10 || /^preuve\.?$/i.test(challenge.proof.trim())) {
    return { ok: false, reason: "sans preuve explicite" };
  }
  return { ok: true };
}

describe("TOWER_CHALLENGE_GENRE_CATALOGUE", () => {
  it("contient au moins 20 défis pour chacun des 15 genres annoncés", () => {
    expect(TOWER_CHALLENGE_GENRES.length).toBeGreaterThanOrEqual(15);
    for (const genre of TOWER_CHALLENGE_GENRES) {
      const count = TOWER_CHALLENGE_GENRE_CATALOGUE.filter(challenge => challenge.genre === genre).length;
      expect(count, `genre ${genre}`).toBeGreaterThanOrEqual(20);
    }
  });

  it("couvre au moins 300 défis au total", () => {
    expect(TOWER_CHALLENGE_GENRE_CATALOGUE.length).toBeGreaterThanOrEqual(300);
  });

  it.each(TOWER_CHALLENGE_GENRE_CATALOGUE)(
    "respecte le format strict : $genre — $title",
    challenge => {
      expect(challenge.title.length, challenge.title).toBeLessThanOrEqual(60);
      expect(challenge.title.trim().length).toBeGreaterThan(0);
      expect(challenge.objective.trim().length).toBeGreaterThan(0);
      expect(challenge.objective).toMatch(/[0-9]/);
      expect(challenge.proof.trim().length).toBeGreaterThan(0);
      expect(challenge.proof.trim().length).toBeGreaterThanOrEqual(10);
      expect(challenge.proof.toLowerCase().trim()).not.toBe("preuve");
      expect(challenge.genre).toBeTruthy();
      expect(TOWER_CHALLENGE_GENRES as readonly string[]).toContain(challenge.genre);
      expect(challenge.exampleGames.length).toBeGreaterThanOrEqual(2);
      expect([1, 2, 3]).toContain(challenge.rewardFloors);
    },
  );

  it("n'a aucun titre dupliqué dans tout le catalogue de genre", () => {
    const titles = TOWER_CHALLENGE_GENRE_CATALOGUE.map(challenge => challenge.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("répartit les difficultés par genre sans être uniformément faciles ou difficiles", () => {
    for (const genre of TOWER_CHALLENGE_GENRES) {
      const rewardFloors = TOWER_CHALLENGE_GENRE_CATALOGUE.filter(challenge => challenge.genre === genre).map(challenge => challenge.rewardFloors);
      expect(new Set(rewardFloors).size, `genre ${genre}`).toBeGreaterThan(1);
      expect(rewardFloors, `genre ${genre}`).toContain(1);
      expect(rewardFloors, `genre ${genre}`).toContain(3);
    }
  });

  it("valide un défi correct", () => {
    const result = validateTowerChallengeShape(TOWER_CHALLENGE_GENRE_CATALOGUE[0]);
    expect(result.ok).toBe(true);
  });

  it("refuse un défi sans preuve", () => {
    const result = validateTowerChallengeShape({ ...TOWER_CHALLENGE_GENRE_CATALOGUE[0], proof: "" });
    expect(result).toEqual({ ok: false, reason: "sans preuve explicite" });
  });

  it("refuse un défi sans jeu ni genre", () => {
    const result = validateTowerChallengeShape({ title: "Défi fantôme", genre: null, exampleGames: null, objective: "", proof: "" });
    expect(result).toEqual({ ok: false, reason: "sans genre" });
  });

  it("refuse un défi dont la preuve est juste le mot « preuve »", () => {
    const result = validateTowerChallengeShape({ ...TOWER_CHALLENGE_GENRE_CATALOGUE[0], proof: "Preuve." });
    expect(result.ok).toBe(false);
  });
});
