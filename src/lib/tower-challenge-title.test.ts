import { describe, expect, it } from "vitest";
import { buildTowerChallengeTitle, TOWER_CHALLENGE_TITLE_MAX } from "@/lib/tower-challenge-title";

describe("buildTowerChallengeTitle", () => {
  it("met le jeu en premier, forme exacte « 🎮 Lance : <jeu> »", () => {
    const title = buildTowerChallengeTitle("Stardew Valley", "Le trophée invisible");
    expect(title.startsWith("🎮 Lance : Stardew Valley")).toBe(true);
    expect(title).toBe("🎮 Lance : Stardew Valley — Le trophée invisible");
  });

  it("tient toujours dans la limite de 60 caractères", () => {
    const title = buildTowerChallengeTitle("Baldur's Gate 3", "Un très long nom de défi qui dépasse largement la place restante dans le titre");
    expect(title.length).toBeLessThanOrEqual(TOWER_CHALLENGE_TITLE_MAX);
    expect(title.startsWith("🎮 Lance : Baldur's Gate 3")).toBe(true);
  });

  it("tronque le nom du défi, jamais le nom du jeu", () => {
    const longGame = "Un Jeu Dont Le Nom Est Déjà Très Long En Lui-Même";
    const title = buildTowerChallengeTitle(longGame, "Un défi");
    expect(title).toContain(longGame);
  });

  it("n'ajoute pas de séparateur vide quand il ne reste plus de place pour le défi", () => {
    const title = buildTowerChallengeTitle("Un Jeu Avec Un Nom Vraiment Extrêmement Long Pour Ce Test", "Un défi");
    expect(title.endsWith(" — ")).toBe(false);
  });
});
