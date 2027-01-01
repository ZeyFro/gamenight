import { describe, expect, it } from "vitest";
import { isYearRecapEnabled } from "./config";
import { dayLabel, defaultRecapYear, nightMoments, nightPlayers, recapYears, SERVER_MIN_NIGHTS, serverNights, shareText, topGames, topPlayers, visibleNights, yearRecapArchiveExpiry, yearRecapExpiredDates, yearWindows, type Night } from "./rules";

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

  it("A68 : 12 mois exacts, y compris les deux directions de l'année bissextile", () => {
    const expiry = (date: string) => yearRecapArchiveExpiry(new Date(date)).toISOString();
    expect(expiry("2024-02-29T21:17:42.123Z")).toBe("2025-02-28T21:17:42.123Z");
    expect(expiry("2024-02-28T21:17:42.123Z")).toBe("2025-02-28T21:17:42.123Z");
    expect(expiry("2023-02-28T21:17:42.123Z")).toBe("2024-02-28T21:17:42.123Z");
    const dates = [
      "2023-02-28T23:59:59.999Z", "2023-03-01T00:00:00.000Z",
      "2024-02-28T21:17:42.123Z", "2024-02-28T23:59:59.999Z",
      "2024-02-29T00:00:00.000Z", "2024-02-29T21:17:42.123Z", "2024-02-29T23:59:59.999Z", "2024-03-01T00:00:00.000Z",
    ].map((date) => new Date(date));
    for (const instant of ["2024-02-28T23:59:59.999Z", "2024-02-29T00:00:00.000Z",
      "2025-02-28T00:00:00.000Z", "2025-02-28T21:17:42.122Z", "2025-02-28T21:17:42.123Z",
      "2025-02-28T23:59:59.999Z", "2025-03-01T00:00:00.000Z"]) {
      const now = new Date(instant);
      const { OR } = yearRecapExpiredDates(now);
      for (const date of dates) {
        expect(OR.some(({ sessionDate: { gte, lte } }) => date <= lte && (!gte || date >= gte)),
          `${date.toISOString()} / ${instant}`).toBe(yearRecapArchiveExpiry(date) <= now);
      }
    }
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

  it(`serveur : rien sous ${SERVER_MIN_NIGHTS} soirées, et celles sans le lecteur seulement par ${SERVER_MIN_NIGHTS} au moins`, () => {
    const known = (at: string, gameId: string, players: string[]) => ({ ...night(at, gameId, players), withViewer: true });
    const three = ["01", "02", "03"].map((day) => night(`2026-05-${day}T20:00:00Z`, "x", ["a", "b"]));
    expect(serverNights(three.slice(0, 2))).toEqual({ nights: 0, games: [], regulars: [], moments: null });
    expect(serverNights(three)).toMatchObject({ nights: 3, games: [{ id: "x", nights: 3 }], regulars: [{ userId: "a", nights: 3 }, { userId: "b", nights: 3 }], moments: { months: { list: [4], nights: 3 }, table: 2 } });
    // Une seule tablée de cinq, un seul jeu « y » en juin : ni l'une ni l'autre ne ressort.
    const rare = night("2026-06-01T20:00:00Z", "y", ["a", "b", "c", "d", "e"]);
    const all = serverNights([...three, rare]);
    expect(all).toMatchObject({ nights: 3, moments: { months: { list: [4], nights: 3 }, table: 2 } });
    expect(all.games).toHaveLength(1);
    expect(all.regulars.map((row) => row.userId)).toEqual(["a", "b"]);
    // Le lecteur en connaît trois : la quatrième, sans lui, n'est comptée nulle part.
    const mine = ["01", "02", "03"].map((day) => known(`2026-05-${day}T20:00:00Z`, "x", ["a", "me"]));
    expect(serverNights([...mine, night("2026-05-04T20:00:00Z", "x", ["a"])])).toMatchObject({ nights: 3, games: [{ nights: 3 }], regulars: [{ userId: "a", nights: 3 }, { userId: "me", nights: 3 }], moments: { months: { list: [4], nights: 3 } } });
  });

  it("serveur : des paliers, jamais un nombre exact ni un ordre qui le trahit", () => {
    const at = (month: number, day: number) => `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T20:00:00Z`;
    const many = (count: number, month: number, gameId: string, players: string[]) => Array.from({ length: count }, (_, index) => night(at(month, index + 1), gameId, players));
    expect([2, 3, 4, 5, 9, 10, 19, 20, 28].map((count) => serverNights(many(count, 1, "x", ["a"])).nights)).toEqual([0, 3, 3, 5, 5, 10, 10, 20, 20]);
    // « z » a une soirée de plus que « a », et juin une de plus que mai : même palier, donc ordre alphabétique et mois ensemble.
    const seen = serverNights([...many(4, 6, "z", ["zoe"]), ...many(3, 5, "a", ["ana"]), ...many(5, 7, "m", ["max"])]);
    expect(seen.games.map(({ id, nights }) => [id, nights])).toEqual([["m", 5], ["a", 3], ["z", 3]]);
    expect(seen.regulars).toEqual([{ userId: "max", nights: 5 }, { userId: "ana", nights: 3 }, { userId: "zoe", nights: 3 }]);
    expect(serverNights([...many(4, 6, "z", ["zoe"]), ...many(3, 5, "a", ["ana"])]).moments?.months).toEqual({ list: [4, 5], nights: 3 });
    // Quatre à égalité : la place perdue l'est par le nom, pas par le nombre.
    expect(serverNights([...many(4, 1, "d", ["d"]), ...many(3, 2, "c", ["c"]), ...many(3, 3, "b", ["b"]), ...many(3, 4, "a", ["a"])], (id) => id).regulars.map((row) => row.userId)).toEqual(["a", "b", "c"]);
  });

  it("le texte partagé saute les lignes vides", () => {
    expect(shareText("Titre", ["Un", null, false, "Deux"])).toBe("Titre\n• Un\n• Deux");
  });
});
