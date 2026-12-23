import { expect, it } from "vitest";
import { RARITIES } from "@/lib/tcg/booster-rules";
import { RARITY_DISPLAY, RARITY_ORDER, rarityLabel, rarityRank } from "@/lib/tcg/rarity-display";

it("suit l'ordre du tirage, sans rareté oubliée", () => {
  expect([...RARITY_ORDER]).toEqual([...RARITIES]);
  expect(Object.keys(RARITY_DISPLAY)).toEqual([...RARITIES]);
  expect(RARITY_ORDER.map(rarityRank)).toEqual([0, 1, 2, 3, 4, 5]);
});

it("donne six libellés français distincts", () => {
  expect(RARITY_ORDER.map(rarityLabel)).toEqual(["Commune", "Rare", "Épique", "Légendaire", "Mythique", "Sommet"]);
});
