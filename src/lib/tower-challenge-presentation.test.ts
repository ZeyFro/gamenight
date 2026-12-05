import { describe, expect, it } from "vitest";
import {
  splitTowerChallengeGameTitle,
  towerChallengeDeadlineLabel,
  towerChallengeProofCodeLabel,
  towerChallengeProofMethodLabel,
  towerChallengeRewardLabel,
} from "./tower-challenge-presentation";

describe("splitTowerChallengeGameTitle", () => {
  it("sépare le préfixe « 🎮 Lance : <jeu> » déjà posé par le moteur d'attribution, sans le dupliquer", () => {
    expect(splitTowerChallengeGameTitle("🎮 Lance : Among Us — Gagne une partie en imposteur"))
      .toEqual({ gameName: "Among Us", title: "Gagne une partie en imposteur" });
  });

  it("reconnaît aussi un séparateur « : » entre le jeu et le titre du défi", () => {
    expect(splitTowerChallengeGameTitle("🎮 Lance : Rocket League : Marque un but en tête-à-queue"))
      .toEqual({ gameName: "Rocket League", title: "Marque un but en tête-à-queue" });
  });

  it("défi legacy sans jeu (ancien catalogue) : aucun préfixe détecté, titre inchangé", () => {
    expect(splitTowerChallengeGameTitle("Invente une recette"))
      .toEqual({ gameName: null, title: "Invente une recette" });
  });

  it("préfixe mal formé (pas de reste exploitable) : repli sur le titre complet, pas de crash", () => {
    expect(splitTowerChallengeGameTitle("🎮 Lance : ")).toEqual({ gameName: null, title: "🎮 Lance : " });
  });
});

describe("towerChallengeProofMethodLabel", () => {
  it("défi mesuré Steam : validation automatique, jamais de dépôt manuel évoqué", () => {
    expect(towerChallengeProofMethodLabel("STEAM_PLAYTIME")).toBe("Vérifié automatiquement par Steam");
  });

  it("défi manuel (measureKind absent) : capture d'écran à poster", () => {
    expect(towerChallengeProofMethodLabel(null)).toContain("capture d’écran");
  });
});

describe("towerChallengeProofCodeLabel", () => {
  it("code clair, jamais le champ technique nu", () => {
    const label = towerChallengeProofCodeLabel("TWR-AB12");
    expect(label).toContain("TWR-AB12");
    expect(label).toContain("Code de preuve");
  });

  it("aucun code à communiquer : rien à afficher", () => {
    expect(towerChallengeProofCodeLabel(null)).toBeNull();
    expect(towerChallengeProofCodeLabel(undefined)).toBeNull();
  });
});

describe("towerChallengeDeadlineLabel", () => {
  it("format lisible « Expire le JJ/MM à HHhMM »", () => {
    // 2026-12-05T13:00:00Z = 14h00 à Paris (heure d'hiver, UTC+1).
    expect(towerChallengeDeadlineLabel(new Date("2026-12-05T13:00:00Z"))).toBe("Expire le 05/12 à 14h00");
  });
});

describe("towerChallengeRewardLabel", () => {
  it("accord singulier/pluriel, sans jargon « rewardFloors »", () => {
    expect(towerChallengeRewardLabel(1)).toBe("+1 étage");
    expect(towerChallengeRewardLabel(3)).toBe("+3 étages");
  });
});
