import { describe, expect, it } from "vitest";
import { CRAFT_COST_MULTIPLIER, FRAGMENTS_PER_RECYCLED_COPY, FRAGMENTS_TO_CRAFT } from "@/lib/tcg/config";
import { checkRecycle, craftCost, recyclableCopies, recycleValue } from "./fragment-rules";

describe("règles des doublons (T05)", () => {
  it("recyclage : 1 / 5 / 20 / 100", () => {
    expect(["COMMON", "RARE", "EPIC", "LEGENDARY"].map(recycleValue)).toEqual([1, 5, 20, 100]);
  });
  it("fabrication : 10 / 50 / 200 / 1000, soit 10 fois le recyclage", () => {
    expect(["COMMON", "RARE", "EPIC", "LEGENDARY"].map(craftCost)).toEqual([10, 50, 200, 1000]);
    for (const rarity of Object.keys(FRAGMENTS_PER_RECYCLED_COPY) as (keyof typeof FRAGMENTS_PER_RECYCLED_COPY)[]) {
      expect(FRAGMENTS_TO_CRAFT[rarity]).toBe(FRAGMENTS_PER_RECYCLED_COPY[rarity] * CRAFT_COST_MULTIPLIER);
    }
  });
  it("mythique, Sommet et valeurs inconnues ne sont ni recyclables ni fabricables", () => {
    for (const rarity of ["MYTHIC", "SUMMIT", "SOMMET", "MYTHIQUE", "", "toString", "__proto__", "constructor"]) {
      expect(recycleValue(rarity)).toBeNull();
      expect(craftCost(rarity)).toBeNull();
      expect(checkRecycle(rarity, 5, 1)).toMatchObject({ ok: false });
    }
  });
  it("on ne recycle jamais la dernière copie", () => {
    expect(recyclableCopies(0)).toBe(0);
    expect(recyclableCopies(1)).toBe(0);
    expect(recyclableCopies(4)).toBe(3);
    expect(checkRecycle("COMMON", 1, 1)).toMatchObject({ ok: false });
    expect(checkRecycle("COMMON", 2, 1)).toEqual({ ok: true, fragments: 1 });
    expect(checkRecycle("EPIC", 4, 3)).toEqual({ ok: true, fragments: 60 });
    expect(checkRecycle("EPIC", 4, 4)).toMatchObject({ ok: false });
  });
  it("refuse un nombre de copies invalide", () => {
    for (const count of [0, -1, 1.5, Number.NaN]) expect(checkRecycle("RARE", 10, count)).toMatchObject({ ok: false });
  });
});
