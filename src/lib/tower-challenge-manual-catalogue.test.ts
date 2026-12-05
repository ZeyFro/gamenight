import { describe, expect, it } from "vitest";
import { TOWER_MANUAL_CHALLENGES } from "./tower-challenge-manual-catalogue";
import { TOWER_TEAM_MANUAL_CHALLENGES } from "./tower-team-challenge-manual-catalogue";

// Nombre : objectif chiffré ("25 éliminations", "3 fois", "5000$") OU nom de succès précis
// ("succès", "Pentakill", "Ace", "Bringer of Death", "Champion", "Victoire Royale", "Eikthyr"…).
const HAS_NUMBER_OR_ACHIEVEMENT = /\d|succès|Pentakill|\bAce\b|Bringer of Death|Champion|Victoire Royale|Eikthyr|The Elder/i;

describe.each([
  ["catalogue solo", TOWER_MANUAL_CHALLENGES],
  ["catalogue équipe", TOWER_TEAM_MANUAL_CHALLENGES],
])("%s : format strict (game/title/objective/proof/rewardFloors)", (_label, catalogue) => {
  it("contient au moins une entrée", () => {
    expect(catalogue.length).toBeGreaterThan(0);
  });

  it.each(catalogue.map((entry, index) => [index, entry] as const))(
    "entrée %i (%s)",
    (_index, entry) => {
      expect(entry.game.trim().length, `game vide : ${entry.title}`).toBeGreaterThan(0);
      expect(entry.title.length, `title trop long : ${entry.title}`).toBeLessThanOrEqual(60);
      expect(entry.title.trim().length, "title vide").toBeGreaterThan(0);
      expect(entry.objective.trim().length, `objective vide : ${entry.title}`).toBeGreaterThan(0);
      expect(HAS_NUMBER_OR_ACHIEVEMENT.test(entry.objective), `objective sans nombre ni succès : ${entry.title} → ${entry.objective}`).toBe(true);
      expect(entry.proof.trim().length, `proof vide : ${entry.title}`).toBeGreaterThan(0);
      expect(
        entry.proof === "Validation automatique via Steam" || entry.proof.startsWith("Poste une capture"),
        `proof hors format attendu : ${entry.title} → ${entry.proof}`,
      ).toBe(true);
      expect(Number.isInteger(entry.rewardFloors), `rewardFloors non entier : ${entry.title}`).toBe(true);
      expect(entry.rewardFloors, `rewardFloors hors bornes : ${entry.title}`).toBeGreaterThanOrEqual(1);
      expect(entry.rewardFloors, `rewardFloors hors bornes : ${entry.title}`).toBeLessThanOrEqual(20);
    },
  );
});

describe("catalogue manuel solo : couverture", () => {
  it("couvre au moins 60 défis", () => {
    expect(TOWER_MANUAL_CHALLENGES.length).toBeGreaterThanOrEqual(60);
  });

  it("couvre les 20 jeux demandés avec 3 défis chacun, difficulté croissante", () => {
    const games = [
      "Counter-Strike 2", "Deadlock", "Apex Legends", "ARC Raiders", "Schedule I", "9 Kings",
      "Minecraft", "League of Legends", "VALORANT", "Rocket League", "Fortnite", "Among Us",
      "Lethal Company", "Phasmophobia", "Valheim", "Sea of Thieves", "Overwatch 2",
      "Rainbow Six Siege", "Dead by Daylight", "Mario Kart",
    ];
    expect(games).toHaveLength(20);
    for (const game of games) {
      const entries = TOWER_MANUAL_CHALLENGES.filter(entry => entry.game === game);
      expect(entries, `${game} : 3 défis attendus`).toHaveLength(3);
      expect(entries.map(entry => entry.rewardFloors).sort((a, b) => a - b), `${game} : difficulté croissante 1/2/3`).toEqual([1, 2, 3]);
    }
  });

  it("n'a aucun titre en doublon", () => {
    const titles = TOWER_MANUAL_CHALLENGES.map(entry => entry.title);
    expect(new Set(titles).size).toBe(titles.length);
  });
});

describe("catalogue manuel équipe : objectifs collectifs", () => {
  it("compte au moins quelques objectifs d'équipe dans un jeu partagé", () => {
    expect(TOWER_TEAM_MANUAL_CHALLENGES.length).toBeGreaterThanOrEqual(5);
  });
});
