import { describe, expect, it } from "vitest";
import { nextParisMidnight, nextParisMonday } from "./paris-reset";

const iso = (fn: (now: Date) => Date, now: string) => fn(new Date(now)).toISOString();

describe("remises à zéro (Paris)", () => {
  it.each([
    ["hiver", "2027-01-05T10:00:00Z", "2027-01-05T23:00:00.000Z"],
    ["été", "2027-07-05T10:00:00Z", "2027-07-05T22:00:00.000Z"],
    ["déjà demain à Paris", "2027-07-05T22:30:00Z", "2027-07-06T22:00:00.000Z"],
    ["minuit pile : le suivant", "2027-01-05T23:00:00Z", "2027-01-06T23:00:00.000Z"],
    ["jour de 23 h (28/03/2027)", "2027-03-27T23:00:00Z", "2027-03-28T22:00:00.000Z"],
    ["jour de 25 h (31/10/2027)", "2027-10-30T22:00:00Z", "2027-10-31T23:00:00.000Z"],
    ["changement d'année", "2026-12-31T12:00:00Z", "2026-12-31T23:00:00.000Z"],
  ])("minuit, %s", (_label, now, expected) => expect(iso(nextParisMidnight, now)).toBe(expected));

  it.each([
    ["mardi", "2027-01-05T10:00:00Z", "2027-01-10T23:00:00.000Z"],
    ["dimanche soir", "2027-01-10T22:59:59Z", "2027-01-10T23:00:00.000Z"],
    ["lundi pile : le suivant", "2027-01-10T23:00:00Z", "2027-01-17T23:00:00.000Z"],
    ["semaine du passage à l'heure d'été", "2027-03-24T10:00:00Z", "2027-03-28T22:00:00.000Z"],
    ["semaine du passage à l'heure d'hiver", "2027-10-27T10:00:00Z", "2027-10-31T23:00:00.000Z"],
  ])("lundi, %s", (_label, now, expected) => expect(iso(nextParisMonday, now)).toBe(expected));
});
