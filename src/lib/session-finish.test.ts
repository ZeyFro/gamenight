import { describe, expect, it } from "vitest";
import { isSessionTooEarly } from "./session-finish";

const wall = (value: string) => new Date(`${value}:00Z`);

describe("isSessionTooEarly (heure murale de Paris)", () => {
  it.each([
    // [instant réel, soirée en heure de Paris, trop tôt ?]
    ["2031-06-10T16:00Z", "2031-06-10T20:00", false], // été : il est 18:00, 2 h pile
    ["2031-06-10T16:00Z", "2031-06-10T20:01", true],
    ["2031-01-10T17:00Z", "2031-01-10T20:00", false], // hiver : il est 18:00
    ["2031-01-10T17:00Z", "2031-01-10T20:01", true],
    ["2031-06-10T16:00Z", "2031-06-09T20:00", false], // passée
    // Passage à l'heure d'été (30 mars 2031) : à 01:00 à Paris, 2 h réelles plus tard il est 04:00.
    ["2031-03-30T00:00Z", "2031-03-30T04:00", false],
    ["2031-03-30T00:00Z", "2031-03-30T04:01", true],
    // Retour à l'heure d'hiver (26 octobre 2031) : à 01:30 à Paris, 2 h réelles plus tard il est 02:30.
    ["2031-10-25T23:30Z", "2031-10-26T02:30", false],
    ["2031-10-25T23:30Z", "2031-10-26T02:31", true],
  ])("à %s, soirée %s : %s", (now, date, expected) => {
    expect(isSessionTooEarly(wall(date), new Date(now.replace("Z", ":00Z")))).toBe(expected);
  });
});
