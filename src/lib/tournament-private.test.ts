import { describe, expect, it } from "vitest";
import { isTournamentPrivateEnabled, tournamentVisibleWhere } from "./tournament-private";

/** C043 : un tournoi privé n'est visible que par son créateur et ses invités cochés. */
describe("tournamentVisibleWhere", () => {
  it("sans lecteur, seuls les tournois publics sont lisibles", () => {
    expect(tournamentVisibleWhere(null)).toEqual({ isPrivate: false });
  });

  it("un lecteur voit les tournois publics, les siens et ceux où il est invité", () => {
    expect(tournamentVisibleWhere("user-1")).toEqual({
      OR: [{ isPrivate: false }, { createdById: "user-1" }, { inviteeIds: { array_contains: ["user-1"] } }],
    });
  });
});

describe("isTournamentPrivateEnabled", () => {
  it("est éteint par défaut", () => {
    expect(isTournamentPrivateEnabled({})).toBe(false);
    expect(isTournamentPrivateEnabled({ TOURNAMENT_PRIVATE_ENABLED: "1" })).toBe(false);
  });

  it("ne s'ouvre que sur la valeur exacte true", () => {
    expect(isTournamentPrivateEnabled({ TOURNAMENT_PRIVATE_ENABLED: "true" })).toBe(true);
  });
});
