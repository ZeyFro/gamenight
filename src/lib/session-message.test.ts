import { describe, expect, it } from "vitest";
import { reminderGameLabel, sessionMessage, type ReminderGameProposal } from "./session-message";

function proposal(gameId: string, name: string, votes: number): ReminderGameProposal {
  return { gameId, game: { name }, votes: Array.from({ length: votes }, (_, index) => ({ id: `${gameId}-${index}` })) };
}

describe("reminderGameLabel — rappel Discord", () => {
  it("vote encore ouvert : jeu en tête et son nombre de voix", () => {
    expect(reminderGameLabel({
      decidedGameId: null,
      proposals: [proposal("palworld", "Palworld", 1), proposal("valheim", "Valheim", 2)],
    })).toBe("Valheim en tête, 2 voix");
  });

  it("une seule voix : même format, « voix » invariable", () => {
    expect(reminderGameLabel({ decidedGameId: null, proposals: [proposal("valheim", "Valheim", 1)] }))
      .toBe("Valheim en tête, 1 voix");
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

  it("égalité en tête : départage alphabétique déterministe", () => {
    expect(reminderGameLabel({
      decidedGameId: null,
      proposals: [proposal("valheim", "Valheim", 2), proposal("palworld", "Palworld", 2)],
    })).toBe("Palworld en tête, 2 voix");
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
    expect(text).toBe("Rappel : Valheim en tête, 2 voix !");
  });
});
