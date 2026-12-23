import { describe, expect, it } from "vitest";
import { RARITIES_WITHOUT_XP_BOOST, XP_BOOST_BY_RARITY, XP_BOOST_DAILY_CAP, XP_BOOST_MAX_PERCENT } from "@/lib/tcg/config";
import { XP_BOOST_REFUSAL, applyXpPercent, cardBoostAppliesTo, effectiveXpPercent, hasXpBoost, xpBoostFor } from "@/lib/tcg/xp-boost-rules";
import { applyBoosterXpBonus } from "@/lib/boost-perks";

describe("boost d'XP par carte : règles pures", () => {
  it("barème proposé : 5 % 1 h, 10 % 3 h, 15 % 12 h, 25 % 24 h", () => {
    expect(xpBoostFor("COMMON")).toEqual({ percent: 5, durationMs: 3_600_000 });
    expect(xpBoostFor("RARE")).toEqual({ percent: 10, durationMs: 3 * 3_600_000 });
    expect(xpBoostFor("EPIC")).toEqual({ percent: 15, durationMs: 12 * 3_600_000 });
    expect(xpBoostFor("LEGENDARY")).toEqual({ percent: 25, durationMs: 24 * 3_600_000 });
    expect(XP_BOOST_DAILY_CAP).toBe(2);
  });

  it("Mythique et Sommet n'ont aucun barème de boost : refusés tant qu'il n'est pas fixé", () => {
    expect(RARITIES_WITHOUT_XP_BOOST).toEqual(["MYTHIC", "SUMMIT"]);
    for (const rarity of ["MYTHIC", "SUMMIT"] as const) {
      expect(hasXpBoost(rarity)).toBe(false);
      expect(Object.keys(XP_BOOST_BY_RARITY)).not.toContain(rarity);
    }
    for (const rarity of ["COMMON", "RARE", "EPIC", "LEGENDARY"] as const) expect(hasXpBoost(rarity)).toBe(true);
    expect(XP_BOOST_REFUSAL).toBe("Cette rareté ne peut pas encore être utilisée pour un boost d'XP.");
  });

  it("aucun barème ne dépasse le plafond absolu", () => {
    for (const { percent } of Object.values(XP_BOOST_BY_RARITY)) expect(percent).toBeLessThanOrEqual(XP_BOOST_MAX_PERCENT);
  });

  it("le plus grand de C089 et de la carte, jamais la somme ni le produit, plafonné", () => {
    expect(effectiveXpPercent(10, 5)).toBe(10);
    expect(effectiveXpPercent(10, 15)).toBe(15);
    expect(effectiveXpPercent(10, 10)).toBe(10);
    expect(effectiveXpPercent(0, 25)).toBe(25);
    expect(effectiveXpPercent(10, 0)).toBe(10);
    expect(effectiveXpPercent(40, 0)).toBe(25);
  });

  it("même arrondi que C089 quand le pourcentage est 10", () => {
    for (const amount of [1, 4, 5, 10, 15, 20, 37, 100]) expect(applyXpPercent(amount, 10)).toBe(applyBoosterXpBonus(amount));
  });

  it("arrondi à l'entier le plus proche, demi vers le haut ; montant nul ou négatif intact", () => {
    expect(applyXpPercent(10, 5)).toBe(11); // 0,5 → 1
    expect(applyXpPercent(9, 5)).toBe(9); // 0,45 → 0
    expect(applyXpPercent(100, 25)).toBe(125);
    expect(applyXpPercent(0, 25)).toBe(0);
    expect(applyXpPercent(-10, 25)).toBe(-10);
    expect(applyXpPercent(10, 0)).toBe(10);
  });

  it("le remboursement de mise est exclu", () => {
    expect(cardBoostAppliesTo("XP_BET_WON")).toBe(false);
    expect(cardBoostAppliesTo("VOTE")).toBe(true);
  });
});
