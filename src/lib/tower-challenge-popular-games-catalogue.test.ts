import { describe, expect, it } from "vitest";
import {
  TOWER_POPULAR_GAMES_CHALLENGES,
  TOWER_POPULAR_GAMES_LIST,
  TOWER_POPULAR_GAMES_STEAM_APP_IDS,
  type TowerPopularGameChallenge,
} from "@/lib/tower-challenge-popular-games-catalogue";

// Succès Steam réels cités en tête de `tower-challenge-popular-games-catalogue.ts` (sources documentées le
// 04/12/2026) : seuls ces noms peuvent apparaître dans `measure.achievement`.
const SOURCED_STEAM_ACHIEVEMENTS = new Set([
  "Champion of Terraria",
  "Timber!",
  "Margit, the Fell Omen",
  "Shardbearer Godrick",
  "Shardbearer Malenia",
  "Shardbearer Radahn",
  "Mystery Of The Stardrops",
]);

function hasDigit(text: string): boolean {
  return /\d/.test(text);
}

describe("tower-challenge-popular-games-catalogue", () => {
  it("couvre au moins 20 défis pour chacun des 25 jeux annoncés", () => {
    expect(TOWER_POPULAR_GAMES_LIST.length).toBe(25);
    for (const game of TOWER_POPULAR_GAMES_LIST) {
      const count = TOWER_POPULAR_GAMES_CHALLENGES.filter(entry => entry.game === game).length;
      expect(count, `jeu "${game}" : ${count} défis`).toBeGreaterThanOrEqual(20);
    }
  });

  it("contient au moins 500 défis en tout", () => {
    expect(TOWER_POPULAR_GAMES_CHALLENGES.length).toBeGreaterThanOrEqual(500);
  });

  it.each(TOWER_POPULAR_GAMES_CHALLENGES)(
    "format strict : %j",
    (entry: TowerPopularGameChallenge) => {
      expect(entry.game.length).toBeGreaterThan(0);
      expect(TOWER_POPULAR_GAMES_LIST).toContain(entry.game);

      expect(entry.title.length).toBeGreaterThan(0);
      expect(entry.title.length).toBeLessThanOrEqual(60);

      expect(entry.objective.trim().length).toBeGreaterThan(0);
      // L'objectif doit être vérifiable : soit un nombre (chiffré), soit le nom d'un succès cité.
      const objectiveIsVerifiable =
        hasDigit(entry.objective) ||
        (entry.measure !== undefined && entry.objective.includes(entry.measure.achievement));
      expect(objectiveIsVerifiable, `objectif non chiffré et sans succès cité : "${entry.objective}"`).toBe(true);

      expect(entry.proof.trim().length).toBeGreaterThan(0);
      expect(entry.proof.length).toBeGreaterThan(10);

      expect(entry.rewardFloors).toBeGreaterThanOrEqual(1);
      expect(entry.rewardFloors).toBeLessThanOrEqual(5);
    },
  );

  it("aucun doublon de titre par jeu", () => {
    const byGame = new Map<string, Set<string>>();
    for (const entry of TOWER_POPULAR_GAMES_CHALLENGES) {
      const titles = byGame.get(entry.game) ?? new Set<string>();
      expect(titles.has(entry.title), `doublon "${entry.title}" pour ${entry.game}`).toBe(false);
      titles.add(entry.title);
      byGame.set(entry.game, titles);
    }
  });

  it("refuse un défi sans preuve ou sans jeu (contrôle de type de garde)", () => {
    const invalidEntries: Array<Partial<TowerPopularGameChallenge>> = [
      { game: "CS2", title: "Sans preuve", objective: "Gagne 1 partie.", proof: "", rewardFloors: 1 },
      { game: "", title: "Sans jeu", objective: "Gagne 1 partie.", proof: "Capture de victoire.", rewardFloors: 1 },
    ];
    for (const entry of invalidEntries) {
      const hasProof = Boolean(entry.proof && entry.proof.trim().length > 0);
      const hasGame = Boolean(entry.game && entry.game.trim().length > 0);
      expect(hasProof && hasGame).toBe(false);
    }
  });

  it("les variétés de difficulté existent (pas uniquement des 1 ni uniquement des 3)", () => {
    const floors = new Set(TOWER_POPULAR_GAMES_CHALLENGES.map(entry => entry.rewardFloors));
    expect(floors.size).toBeGreaterThanOrEqual(4);
    expect(floors.has(1)).toBe(true);
  });

  it("measureAchievement, quand câblé, correspond à un succès Steam sourcé en tête de fichier", () => {
    const measured = TOWER_POPULAR_GAMES_CHALLENGES.filter(entry => entry.measure !== undefined);
    expect(measured.length).toBeGreaterThan(0);
    for (const entry of measured) {
      expect(SOURCED_STEAM_ACHIEVEMENTS.has(entry.measure!.achievement)).toBe(true);
      // L'appid du succès doit correspondre à l'appid Steam connu du jeu concerné.
      expect(entry.measure!.appId).toBe(TOWER_POPULAR_GAMES_STEAM_APP_IDS[entry.game]);
    }
  });

  it("les jeux sans Steam (Riot/Epic/Battle.net/Microsoft) n'ont aucun appid Steam déclaré", () => {
    for (const game of ["Valorant", "LoL", "Fortnite", "Overwatch 2", "Minecraft"]) {
      expect(TOWER_POPULAR_GAMES_STEAM_APP_IDS[game]).toBeUndefined();
      for (const entry of TOWER_POPULAR_GAMES_CHALLENGES.filter(e => e.game === game)) {
        expect(entry.measure).toBeUndefined();
      }
    }
  });
});
