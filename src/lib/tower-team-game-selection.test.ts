import { describe, expect, it } from "vitest";
import { selectTeamChallengeDefinition, TOWER_TEAM_CHALLENGE_MIN_OWNERS } from "@/lib/tower-team-game-selection";

describe("selectTeamChallengeDefinition", () => {
  it("n'attribue jamais un défi sans jeu associé", () => {
    const candidates = [{ id: "a", gameId: null }];
    expect(selectTeamChallengeDefinition(candidates, new Map([["game", 5]]), () => 0)).toBeNull();
  });

  it("n'attribue jamais un jeu possédé par moins de 2 membres actifs", () => {
    const candidates = [{ id: "a", gameId: "game-1" }];
    const counts = new Map([["game-1", TOWER_TEAM_CHALLENGE_MIN_OWNERS - 1]]);
    expect(selectTeamChallengeDefinition(candidates, counts, () => 0)).toBeNull();
  });

  it("attribue un défi dont le jeu est possédé par au moins 2 membres actifs", () => {
    const candidates = [{ id: "a", gameId: "game-1" }];
    const counts = new Map([["game-1", 2]]);
    expect(selectTeamChallengeDefinition(candidates, counts, () => 0)?.id).toBe("a");
  });

  it("préfère le jeu le plus partagé dans l'équipe s'il y a un choix", () => {
    const candidates = [{ id: "shared-less", gameId: "game-1" }, { id: "shared-more", gameId: "game-2" }];
    const counts = new Map([["game-1", 2], ["game-2", 4]]);
    expect(selectTeamChallengeDefinition(candidates, counts, () => 0)?.id).toBe("shared-more");
  });

  it("renvoie null si aucun candidat n'est éligible", () => {
    expect(selectTeamChallengeDefinition([], new Map(), () => 0)).toBeNull();
  });
});
