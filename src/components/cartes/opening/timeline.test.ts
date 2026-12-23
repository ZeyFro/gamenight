import { describe, expect, it } from "vitest";
import { OPENING_ROUTES, OPENING_TOTAL_MS, arrangeHand, pickRoute, suspenseMs } from "./timeline";

describe("calendrier de l'ouverture", () => {
  it("dure 4 / 5 / 6,5 / 8 / 11 / 14 s", () => {
    expect([...OPENING_TOTAL_MS]).toEqual([4000, 5000, 6500, 8000, 11000, 14000]);
    expect(OPENING_TOTAL_MS.map((_, rank) => suspenseMs(rank))).toEqual([2700, 3480, 4730, 5970, 8690, 11340]);
  });

  it("tire un parcours parmi les trois, sans connaître la rareté", () => {
    expect([0, 0.34, 0.67, 0.999, 1].map((value) => pickRoute(() => value))).toEqual(["normal", "stairs", "mirror", "mirror", "mirror"]);
    expect(pickRoute.length).toBe(0);
    expect(OPENING_ROUTES).toHaveLength(3);
  });

  it("place la meilleure carte au centre, la nouvelle en cas d'égalité, sans mélanger les autres", () => {
    const hand = (cards: [string, number, boolean?][]) => arrangeHand(cards, ([, rank]) => rank, ([, , isNew]) => Boolean(isNew)).map(([name]) => name).join("");
    expect(hand([["a", 5], ["b", 0], ["c", 1], ["d", 0], ["e", 2]])).toBe("bcade");
    expect(hand([["a", 1], ["b", 0], ["c", 0], ["d", 1, true], ["e", 0]])).toBe("abdce");
    expect(hand([["a", 0], ["b", 0], ["c", 0], ["d", 0], ["e", 0]])).toBe("bcade");
    expect(hand([["a", 0], ["b", 3]])).toBe("ab");
    expect(hand([])).toBe("");
  });
});
