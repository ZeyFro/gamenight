import { describe, expect, it } from "vitest";
import { reminderGameLabel, resolveLeadingProposal, sessionMessage, type ReminderGameProposal } from "./session-message";

function proposal(gameId: string, name: string, votes: number): ReminderGameProposal {
  return { gameId, game: { name }, votes: Array.from({ length: votes }, (_, index) => ({ id: `${gameId}-${index}` })) };
}

describe("reminderGameLabel — rappel Discord", () => {
  it("vote encore ouvert : nom du jeu et nombre de voix, sans « en tête »", () => {
    expect(reminderGameLabel({
      decidedGameId: null,
      proposals: [proposal("palworld", "Palworld", 1), proposal("valheim", "Valheim", 2)],
    })).toBe("Valheim, 2 voix");
  });

  it("une seule voix : même format, « voix » invariable", () => {
    expect(reminderGameLabel({ decidedGameId: null, proposals: [proposal("valheim", "Valheim", 1)] }))
      .toBe("Valheim, 1 voix");
  });

  it("aucun vote : repli « le jeu à choisir » via sessionMessage", async () => {
    const label = reminderGameLabel({ decidedGameId: null, proposals: [proposal("valheim", "Valheim", 0)] });
    expect(label).toBeUndefined();
    const text = await sessionMessage(
      { date: new Date(Date.now() + 24 * 3600_000), customReminderMessage: "{jeu} à {heure}", createdById: "c" },
      "reminder",
      { creatorName: "Créateur", gameName: label }
    );
    expect(text).toContain("le jeu à choisir");
  });

  it("jeu décidé : affiche son nom, même si un autre jeu a plus de voix", () => {
    expect(reminderGameLabel({
      decidedGameId: "palworld",
      proposals: [proposal("palworld", "Palworld", 1), proposal("valheim", "Valheim", 3)],
    })).toBe("Palworld");
  });

  it("égalité en tête : même format, premier proposé retenu (même règle que l'embed « Soirée »)", () => {
    const proposals = [proposal("valheim", "Valheim", 2), proposal("palworld", "Palworld", 2)];
    expect(reminderGameLabel({ decidedGameId: null, proposals })).toBe("Valheim, 2 voix");
    expect(resolveLeadingProposal(proposals)?.game.name).toBe("Valheim");
  });

  it("le libellé du vote est inséré dans le message de rappel", async () => {
    const gameName = reminderGameLabel({
      decidedGameId: null,
      proposals: [proposal("valheim", "Valheim", 2), proposal("palworld", "Palworld", 1)],
    });
    const text = await sessionMessage(
      { date: new Date(Date.now() + 24 * 3600_000), customReminderMessage: "Rappel : {jeu} !", createdById: "c" },
      "reminder",
      { creatorName: "Créateur", gameName }
    );
    expect(text).toBe("Rappel : Valheim, 2 voix !");
  });
});
