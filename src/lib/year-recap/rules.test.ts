import { describe, expect, it } from "vitest";
import { isYearRecapEnabled } from "./config";
import { dayLabel, defaultRecapYear, nightMoments, nightPlayers, recapYears, shareText, topGames, topPlayers, visibleNights, yearWindows, type Night } from "./rules";

const game = (id: string) => ({ id, name: `Jeu ${id}`, cover: null });
const night = (at: string, gameId: string | null, players: string[], live = true): Night => ({ at: new Date(at), game: gameId ? game(gameId) : null, players: new Set(players), live });

describe("bilan de l'année : règles", () => {
  it("éteint sauf valeur exacte, et seulement avec la V6", () => {
    const v6 = { V6_ENABLED: "true", NEW_DESIGN_ENABLED: "true" };
    for (const value of [undefined, "", "TRUE", "1", " true"]) expect(isYearRecapEnabled({ ...v6, YEAR_RECAP_ENABLED: value })).toBe(false);
    expect(isYearRecapEnabled({ YEAR_RECAP_ENABLED: "true" })).toBe(false);
    expect(isYearRecapEnabled({ ...v6, YEAR_RECAP_ENABLED: "true" })).toBe(true);
  });

  it("borne l'année à minuit à Paris, dans les deux conventions", () => {
    const { wall, instant } = yearWindows(2026);
    expect(wall).toEqual({ gte: new Date("2026-01-01T00:00:00Z"), lt: new Date("2027-01-01T00:00:00Z") });
    expect(instant).toEqual({ gte: new Date("2025-12-31T23:00:00Z"), lt: new Date("2026-12-31T23:00:00Z") });
  });

  it("propose les années depuis la première activité ; en janvier, l'année finie", () => {
    const december = new Date("2026-12-24T12:00:00Z");
    const january = new Date("2027-01-02T12:00:00Z");
    expect(recapYears(null, december)).toEqual([2026]);
    expect(recapYears(new Date("2024-05-01T00:00:00Z"), december)).toEqual([2026, 2025, 2024]);
    expect(recapYears(new Date("2030-05-01T00:00:00Z"), december)).toEqual([2026]);
    expect(defaultRecapYear([2026, 2025], december)).toBe(2026);
    expect(defaultRecapYear([2027, 2026], january)).toBe(2026);
    expect(defaultRecapYear([2027], january)).toBe(2027);
  });

  it("la présence saisie l'emporte sur le vote", () => {
    expect([...nightPlayers(["a", "b"], [{ userId: "b", present: false }, { userId: "c", present: true }])]).toEqual(["a", "c"]);
  });

  it("retire les joueurs non autorisés, et les soirées où il ne reste personne", () => {
    const shown = visibleNights([night("2026-01-01T20:00:00Z", "x", ["a", "cache"]), night("2026-01-02T20:00:00Z", "x", ["cache"])], new Set(["a"]));
    expect(shown.map(({ players }) => [...players])).toEqual([["a"]]);
  });

  it("classe jeux et joueurs, trois au plus, ordre stable", () => {
    const nights = [
      night("2026-01-01T20:00:00Z", "b", ["me", "z"]), night("2026-01-02T20:00:00Z", "a", ["me", "y"]), night("2026-01-03T20:00:00Z", "c", ["me", "z"]),
      night("2026-01-04T20:00:00Z", "c", ["me", "x", "w"]), night("2026-01-05T20:00:00Z", null, ["me"]), night("2026-01-06T20:00:00Z", "d", ["me", "x"], false),
    ];
    expect(topGames(nights).map(({ id, nights: count }) => [id, count])).toEqual([["c", 2], ["a", 1], ["b", 1]]);
    // La soirée effacée ne crée jamais de compagnon.
    expect(topPlayers(nights, "me")).toEqual([{ userId: "z", nights: 2 }, { userId: "w", nights: 1 }, { userId: "x", nights: 1 }]);
    expect(topPlayers(nights)[0]).toEqual({ userId: "me", nights: 6 });
  });

  it("moments forts : première soirée, mois le plus rempli, plus grande tablée", () => {
    expect(nightMoments([])).toBeNull();
    expect(nightMoments([night("2026-05-02T20:00:00Z", "a", ["a", "b", "c"]), night("2026-03-01T20:00:00Z", "b", ["a"]), night("2026-05-09T20:00:00Z", "a", ["a"])]))
      .toEqual({ first: { at: new Date("2026-03-01T20:00:00Z"), game: "Jeu b" }, busiest: { month: 4, nights: 2 }, biggest: 3 });
    expect(nightMoments([night("2026-05-02T20:00:00Z", "a", ["a"])])?.biggest).toBeNull();
    expect(dayLabel(new Date("2026-03-01T20:00:00Z"))).toBe("1er mars");
    expect(dayLabel(new Date("2026-03-11T20:00:00Z"))).toBe("11 mars");
  });

  it("le texte partagé saute les lignes vides", () => {
    expect(shareText("Titre", ["Un", null, false, "Deux"])).toBe("Titre\n• Un\n• Deux");
  });
});
