import { describe, expect, it } from "vitest";
import { wantsTournamentAnnouncement } from "./tournament-announce-choice";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

describe("wantsTournamentAnnouncement", () => {
  it("case cochée : annonce", () => {
    expect(wantsTournamentAnnouncement(form({ announceChoice: "1", announcePublicly: "on" }))).toBe(true);
  });

  it("case décochée (le navigateur n'envoie pas le champ) : aucune annonce", () => {
    expect(wantsTournamentAnnouncement(form({ announceChoice: "1" }))).toBe(false);
  });

  it("valeur inattendue : aucune annonce", () => {
    expect(wantsTournamentAnnouncement(form({ announceChoice: "1", announcePublicly: "true" }))).toBe(false);
  });

  it("sans le marqueur (ancien formulaire) : comportement historique, annonce", () => {
    expect(wantsTournamentAnnouncement(form({}))).toBe(true);
    expect(wantsTournamentAnnouncement(form({ announceChoice: "0" }))).toBe(true);
  });
});
