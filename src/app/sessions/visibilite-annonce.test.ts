import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * A26 (constat du 29/11/2026) : le libellé « Visibilité : Publique » ne disait pas
 * qu'une soirée sans jeu retenu n'est jamais annoncée dans #🎮・soirées.
 */
const page = readFileSync("src/app/sessions/page.tsx", "utf8");
const procedures = readFileSync("docs/PROCEDURES_PREUVES.md", "utf8");

describe("A26 : le cas « publique sans jeu » est expliqué", () => {
  it("le libellé de visibilité nomme l'annonce et la condition du jeu retenu", () => {
    expect(page).toContain("n&apos;est annoncée dans #🎮・soirées que si un jeu est retenu");
    expect(page).toContain("sans jeu, elle n&apos;y apparaît pas");
  });

  it("la procédure C003 rappelle qu'une soirée publique sans jeu n'est pas annoncée", () => {
    expect(procedures).toContain("une soirée PUBLIQUE sans jeu retenu n'est jamais annoncée");
  });
});
