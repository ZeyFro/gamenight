import { describe, expect, it } from "vitest";
import { canLaunchTournament, launchBlockedMessage, minParticipantsToLaunch } from "./tournaments";

describe("lancement anticipé d'un tournoi : minimum d'inscrits affiché", () => {
  it("individuel : au moins un joueur par match du premier tour (tableau de 8 → 4 inscrits)", () => {
    expect(minParticipantsToLaunch(8, "INDIVIDUAL")).toBe(4);
    expect(minParticipantsToLaunch(5, "INDIVIDUAL")).toBe(4); // tableau de 8 places
    expect(minParticipantsToLaunch(4, "INDIVIDUAL")).toBe(2);
    expect(minParticipantsToLaunch(2, "INDIVIDUAL")).toBe(1);
    expect(minParticipantsToLaunch(16, "INDIVIDUAL")).toBe(8);
  });
  it("par équipes : 4 inscrits au minimum, en nombre pair", () => {
    expect(minParticipantsToLaunch(8, "TEAMS")).toBe(4);
    expect(canLaunchTournament(4, 8, "TEAMS")).toBe(true);
    expect(canLaunchTournament(5, 8, "TEAMS")).toBe(false);
    expect(canLaunchTournament(6, 8, "TEAMS")).toBe(true);
    expect(launchBlockedMessage(5, 8, "TEAMS")).toBe("Il faut un nombre pair d'inscrits pour lancer un tournoi par familles.");
  });
  it("2 inscrits sur un tournoi de 8 places : lancement impossible, message explicite (le cas du POST 200 sans effet)", () => {
    expect(canLaunchTournament(2, 8, "INDIVIDUAL")).toBe(false);
    expect(launchBlockedMessage(2, 8, "INDIVIDUAL")).toBe(
      "Il faut au moins 4 inscrits pour lancer ce tournoi (tableau de 8 places, un joueur au moins par match) : il en manque 2.",
    );
  });
  it("2 inscrits sur un tournoi de 4 places : lancement possible, aucun message", () => {
    expect(canLaunchTournament(2, 4, "INDIVIDUAL")).toBe(true);
    expect(launchBlockedMessage(2, 4, "INDIVIDUAL")).toBeNull();
  });
});
