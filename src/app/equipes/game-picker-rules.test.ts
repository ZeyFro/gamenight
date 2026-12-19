import { describe, expect, it } from "vitest";
import { filterTeamGameOptions, uniqueTeamGameOptions } from "./game-picker-rules";

const games = [
  { id: "1", name: "Valheim" },
  { id: "2", name: " valheim " },
  { id: "3", name: "Pokémon" },
  { id: "4", name: "Minecraft" },
];

describe("GamePicker", () => {
  it("hides duplicate labels and preserves the original list", () => {
    expect(uniqueTeamGameOptions(games)).toEqual([games[0], games[2], games[3]]);
    expect(games).toHaveLength(4);
  });
  it("searches ignoring accents and case", () => {
    expect(filterTeamGameOptions(uniqueTeamGameOptions(games), "POKEMON")).toEqual([games[2]]);
    expect(filterTeamGameOptions(uniqueTeamGameOptions(games), "mine")).toEqual([games[3]]);
  });
  it("alias connu : « CS2 » trouve « Counter-Strike 2 » (sélecteur du site, /soiree creer, projets, niveaux)", () => {
    const cs = [...games, { id: "9", name: "Counter-Strike 2" }];
    expect(filterTeamGameOptions(cs, "CS2")).toEqual([cs[4]]);
    expect(filterTeamGameOptions(uniqueTeamGameOptions(cs), "valheim")).toEqual([games[0]]);
  });
  it("shows all unique names when search is empty", () => {
    expect(filterTeamGameOptions(uniqueTeamGameOptions(games), " ")).toHaveLength(3);
  });
});
