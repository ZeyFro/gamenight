import { describe, it, expect } from "vitest";
import { tournamentCreateBlockReason, TOURNAMENT_GAME_REQUIRED_MESSAGE } from "./tournament-create-block";

describe("tournamentCreateBlockReason", () => {
  it("explique le blocage tant qu'aucun jeu n'est choisi", () => {
    expect(tournamentCreateBlockReason(false)).toBe(TOURNAMENT_GAME_REQUIRED_MESSAGE);
    expect(TOURNAMENT_GAME_REQUIRED_MESSAGE).toMatch(/jeu/);
  });
  it("ne bloque pas une fois le jeu choisi", () => {
    expect(tournamentCreateBlockReason(true)).toBeNull();
  });
});
