import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Audit visuel du 23/11/2026 (A13) : l'aide du rappel personnalisé d'une soirée montrait le jargon technique
 * « {pote} {jeu} {heure} » au lieu d'expliquer la fonction en français simple. Le formulaire doit rester
 * compréhensible par un nouveau venu : une phrase, un exemple concret, aucun jeton à recopier.
 */
describe("(A13) aide du rappel personnalisé de soirée", () => {
  const page = readFileSync("src/components/sessions/SessionCreateFields.tsx", "utf8");

  it("n'affiche plus les jetons {pote}, {jeu} ni {heure} dans l'aide ni dans l'exemple", () => {
    expect(page).not.toContain("{pote}");
    expect(page).not.toContain("{jeu}");
    expect(page).not.toContain("{heure}");
  });

  it("explique en une phrase, avec un exemple concret", () => {
    expect(page).toContain("Ce message remplace le texte habituel du rappel.");
    expect(page).toContain("Exemple : « Yo, ce soir on joue à Valheim à 21 h, tu viens ? »");
    expect(page).toContain("Message de rappel personnalisé (optionnel)");
  });
});
