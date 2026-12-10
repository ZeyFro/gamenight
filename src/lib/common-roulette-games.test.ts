import { describe, expect, it } from "vitest";
import { commonRouletteGames, type CommonRouletteParticipant } from "./common-roulette-games";

const game = (id: string, changes: Record<string, unknown> = {}) => ({
  id, name: id, coverUrl: null, minPlayers: 1, maxPlayers: 10,
  isCoop: false, playInfoManual: false, igdbDetails: { genres: ["Puzzle"] }, ...changes,
});
const player = (id: string, games: ReturnType<typeof game>[] | null): CommonRouletteParticipant => ({
  id, games, preferredGameCategories: [], refusedGameCategories: [],
});

describe("jeux communs de la roulette instantanée", () => {
  it("intersectionne dix joueurs, exige une bibliothèque connue et conserve un seul jeu commun", () => {
    const roster = Array.from({ length: 9 }, (_, i) => player(`p${i}`, [game("shared"), game(`only-${i}`)]));
    roster.push(player("p9", [game("shared")]));
    const result = commonRouletteGames(roster, 10);
    expect(result.knownLibraryCount).toBe(10);
    expect(result.games.map(({ id }) => id)).toEqual(["shared"]);
  });

  it("échoue fermé si une bibliothèque du roster est inconnue, même si les neuf autres ont un jeu commun", () => {
    const roster = Array.from({ length: 9 }, (_, i) => player(`p${i}`, [game("shared")]));
    roster.push(player("p9", null));
    expect(commonRouletteGames(roster, 10)).toMatchObject({ knownLibraryCount: 9, games: [] });
  });

  it("exclut un jeu hors capacité et les jeux refusés par un participant", () => {
    const first = player("a", [game("too-small", { maxPlayers: 1 }), game("refused"), game("ok")]);
    const second = { ...player("b", [game("too-small"), game("refused"), game("ok")]), refusedGameCategories: ["PUZZLE"] };
    expect(commonRouletteGames([first, second], 2).games).toEqual([]);
  });

  it("affiche zéro résultat sans bibliothèque vide ou jeu partagé", () => {
    expect(commonRouletteGames([player("a", []), player("b", [game("x")])], 2)).toMatchObject({ knownLibraryCount: 2, games: [] });
    expect(commonRouletteGames([player("a", [game("a")]), player("b", [game("b")])], 2).games).toEqual([]);
  });
});
