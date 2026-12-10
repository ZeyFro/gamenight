import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * A26 (constat du 29/11/2026) : le libellé « Visibilité : Publique » disait à tort
 * qu'une soirée sans jeu retenu n'est jamais annoncée dans #🎮・soirées. Depuis la
 * carte publique (#706), une soirée PUBLIQUE est annoncée dès sa création, même
 * avant le choix du jeu (carte « vote en cours »), puis éditée avec le jeu retenu.
 */
const page = readFileSync("src/components/sessions/SessionPlanningFields.tsx", "utf8");
const procedures = readFileSync("docs/PROCEDURES_PREUVES.md", "utf8");

describe("A26 : l'annonce publique est expliquée sans contredire #706", () => {
  it("le libellé de visibilité dit l'annonce dès la création et le jeu après le vote", () => {
    expect(page).toContain("est annoncée dans #🎮・soirées dès sa création");
    expect(page).toContain("même avant le choix du");
    expect(page).toContain("le jeu retenu y apparaît une");
    expect(page).not.toContain("que si un jeu est retenu");
  });

  it("la procédure C003 décrit la carte publique dès la création", () => {
    expect(procedures).toContain("une soirée PUBLIQUE est annoncée dans #🎮・soirées **dès sa création**");
  });
});
