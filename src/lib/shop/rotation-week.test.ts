import { describe, expect, it } from "vitest";
import { getNextShopWeek, getPreviousShopWeek, getShopWeek, SHOP_WEEK_KEY_PATTERN } from "./rotation-week";

const HOUR = 3_600_000;
const iso = (d: Date) => d.toISOString();

describe("getShopWeek", () => {
  it("milieu de semaine d'hiver : lundi 00:00 Paris (UTC+1) → lundi suivant", () => {
    const w = getShopWeek(new Date("2026-12-22T10:00:00Z"));
    expect(w.weekKey).toBe("2026-W52");
    expect(iso(w.startsAt)).toBe("2026-12-20T23:00:00.000Z");
    expect(iso(w.endsAt)).toBe("2026-12-27T23:00:00.000Z");
    expect(w.msRemaining).toBe(w.endsAt.getTime() - Date.parse("2026-12-22T10:00:00Z"));
  });

  it("le lundi à minuit pile (heure de Paris) ouvre la nouvelle semaine ; une milliseconde avant, l'ancienne", () => {
    const monday = new Date("2026-12-20T23:00:00.000Z");
    expect(getShopWeek(monday).weekKey).toBe("2026-W52");
    expect(getShopWeek(monday).startsAt.getTime()).toBe(monday.getTime());
    expect(getShopWeek(monday).msRemaining).toBe(7 * 24 * HOUR);
    const before = new Date(monday.getTime() - 1);
    expect(getShopWeek(before).weekKey).toBe("2026-W51");
    expect(getShopWeek(before).msRemaining).toBe(1);
  });

  it("le dimanche 23:59:59 Paris reste dans la semaine ; une seconde plus tard c'est la suivante", () => {
    const sunday = new Date("2026-12-27T22:59:59Z"); // dimanche 23:59:59 (UTC+1)
    expect(getShopWeek(sunday).weekKey).toBe("2026-W52");
    expect(getShopWeek(sunday).msRemaining).toBe(1000);
    expect(getShopWeek(new Date("2026-12-27T23:00:00Z")).weekKey).toBe("2026-W53");
  });

  it("n'est pas l'UTC naïf : lundi 00:30 Paris est encore dimanche en UTC", () => {
    const w = getShopWeek(new Date("2026-12-20T23:30:00Z")); // lundi 21 00:30 Paris
    expect(w.weekKey).toBe("2026-W52");
    // en été, dimanche 22:30 UTC = lundi 00:30 Paris (UTC+2)
    expect(getShopWeek(new Date("2026-07-05T22:30:00Z")).weekKey).toBe("2026-W28");
    expect(iso(getShopWeek(new Date("2026-07-05T22:30:00Z")).startsAt)).toBe("2026-07-05T22:00:00.000Z");
  });

  it("semaine du passage à l'heure d'été (dernier dimanche de mars) : 167 h", () => {
    const w = getShopWeek(new Date("2026-03-25T12:00:00Z"));
    expect(iso(w.startsAt)).toBe("2026-03-22T23:00:00.000Z"); // lundi 23 mars 00:00 CET
    expect(iso(w.endsAt)).toBe("2026-03-29T22:00:00.000Z"); // lundi 30 mars 00:00 CEST
    expect((w.endsAt.getTime() - w.startsAt.getTime()) / HOUR).toBe(167);
    // dimanche 29 mars 12:00 Paris : toujours cette semaine
    expect(getShopWeek(new Date("2026-03-29T10:00:00Z")).weekKey).toBe(w.weekKey);
    expect(getNextShopWeek(new Date("2026-03-29T10:00:00Z")).weekKey).not.toBe(w.weekKey);
  });

  it("semaine du retour à l'heure d'hiver (dernier dimanche d'octobre) : 169 h", () => {
    const w = getShopWeek(new Date("2026-10-22T12:00:00Z"));
    expect(iso(w.startsAt)).toBe("2026-10-18T22:00:00.000Z"); // lundi 19 octobre 00:00 CEST
    expect(iso(w.endsAt)).toBe("2026-10-25T23:00:00.000Z"); // lundi 26 octobre 00:00 CET
    expect((w.endsAt.getTime() - w.startsAt.getTime()) / HOUR).toBe(169);
    // dimanche 25 octobre 23:30 Paris (UTC+1) : dernière demi-heure de la semaine
    const late = new Date("2026-10-25T22:30:00Z");
    expect(getShopWeek(late).weekKey).toBe(w.weekKey);
    expect(getShopWeek(late).msRemaining).toBe(HOUR / 2);
  });

  it("frontière d'année ISO : 2026-W53 puis 2027-W01 ; 2025-12-29 est en 2026-W01", () => {
    expect(getShopWeek(new Date("2026-12-30T12:00:00Z")).weekKey).toBe("2026-W53");
    expect(getShopWeek(new Date("2027-01-04T12:00:00Z")).weekKey).toBe("2027-W01");
    expect(getShopWeek(new Date("2025-12-29T12:00:00Z")).weekKey).toBe("2026-W01");
  });

  it("toutes les clés produites respectent le format, sur deux ans de lundis", () => {
    for (let t = Date.parse("2026-01-01T00:00:00Z"); t < Date.parse("2028-01-01T00:00:00Z"); t += 6 * 3_600_000) {
      expect(getShopWeek(new Date(t)).weekKey).toMatch(SHOP_WEEK_KEY_PATTERN);
    }
  });

  it("refuse une date invalide", () => {
    expect(() => getShopWeek(new Date("n'importe quoi"))).toThrow();
    expect(() => getNextShopWeek(new Date("n'importe quoi"))).toThrow();
  });
});

describe("getPreviousShopWeek", () => {
  it("se termine au début de la semaine courante, y compris au passage d'année et au changement d'heure", () => {
    for (const [iso, expected] of [["2027-01-04T12:00:00Z", "2026-W53"], ["2026-12-28T12:00:00Z", "2026-W52"], ["2026-03-30T12:00:00Z", "2026-W13"]] as const) {
      const now = new Date(iso);
      const previous = getPreviousShopWeek(now);
      expect(previous.weekKey).toBe(expected);
      expect(previous.endsAt).toEqual(getShopWeek(now).startsAt);
    }
    expect(() => getPreviousShopWeek(new Date("n'importe quoi"))).toThrow();
  });
});

describe("getNextShopWeek", () => {
  it("l'aperçu commence exactement quand la semaine courante finit, et dure une semaine", () => {
    const now = new Date("2026-12-22T10:00:00Z");
    const cur = getShopWeek(now);
    const next = getNextShopWeek(now);
    expect(next.weekKey).toBe("2026-W53");
    expect(next.startsAt.getTime()).toBe(cur.endsAt.getTime());
    expect(iso(next.endsAt)).toBe("2027-01-03T23:00:00.000Z");
    expect(next.msRemaining).toBe(next.endsAt.getTime() - now.getTime());
  });

  it("le dimanche 23:59:59, l'aperçu est la semaine qui commence une seconde plus tard", () => {
    const now = new Date("2026-12-27T22:59:59Z");
    expect(getNextShopWeek(now).startsAt.getTime() - now.getTime()).toBe(1000);
  });
});
