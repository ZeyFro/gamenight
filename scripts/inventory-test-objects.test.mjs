// Garde de non-régression du nettoyage : seuls les marqueurs explicites sont
// candidats, aucun objet réel ne doit jamais être listé.
import { describe, expect, it } from "vitest";
import { isTestObjectName, isTestTeamName, selectTestObjects } from "./inventory-test-objects-lib.mjs";

describe("reconnaissance des objets [TEST]", () => {
  it("reconnaît le marqueur [TEST], quelle que soit la casse", () => {
    expect(isTestObjectName("[TEST] Soirée C003")).toBe(true);
    expect(isTestObjectName("[test] tournoi")).toBe(true);
    expect(isTestObjectName("Défi [Test] Steam — 30 minutes")).toBe(true);
  });

  it("ne reconnaît jamais un objet réel, même avec « test » dans le nom", () => {
    expect(isTestObjectName("Soirée test")).toBe(false);
    expect(isTestObjectName("TEST")).toBe(false);
    expect(isTestObjectName("Tournoi de la rentrée")).toBe(false);
    expect(isTestObjectName("Le Testeur fou")).toBe(false);
    expect(isTestObjectName("[TESTING] soirée")).toBe(false);
    expect(isTestObjectName("")).toBe(false);
    expect(isTestObjectName(null)).toBe(false);
  });

  it("reconnaît uniquement l'équipe TEST RECETTE", () => {
    expect(isTestTeamName("TEST RECETTE")).toBe(true);
    expect(isTestTeamName("test-recette")).toBe(true);
    expect(isTestTeamName("TEST RECETTE 🧪")).toBe(true);
    expect(isTestTeamName("Les Testeurs")).toBe(false);
    expect(isTestTeamName("Recette")).toBe(false);
    expect(isTestTeamName("TEST")).toBe(false);
  });

  it("selectTestObjects ne garde que les candidats et ajoute le type", () => {
    const rows = [
      { id: "1", label: "[TEST] Soirée A" },
      { id: "2", label: "Soirée réelle" },
      { id: "3", label: "[TEST] Soirée B" },
    ];
    expect(selectTestObjects(rows, "session")).toEqual([
      { kind: "session", id: "1", label: "[TEST] Soirée A" },
      { kind: "session", id: "3", label: "[TEST] Soirée B" },
    ]);
  });
});
