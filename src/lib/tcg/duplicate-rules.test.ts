import { describe, expect, it } from "vitest";
import { boosterDayKey } from "@/lib/tcg/booster-rules";
import {
  CRAFT_FRAGMENT_COST,
  RARITIES_NEVER_CRAFTABLE,
  RARITIES_WITHOUT_RECYCLING,
  RECYCLE_REFUSAL,
  craftBlocker,
  isCraftableRarity,
  isRecyclableRarity,
  RECYCLE_FRAGMENTS,
  TRADE_DAILY_CAP,
  isExclusiveCard,
  recycleGain,
  spareCopies,
  tradeWindowStart,
} from "@/lib/tcg/duplicate-rules";

/** Dernier minuit Europe/Paris avant `nowMs` (instant du premier changement de jour Paris), trouvé à la minute près. */
function lastParisMidnightMs(nowMs: number): number {
  let ms = Math.floor(nowMs / 60_000) * 60_000;
  const today = boosterDayKey(new Date(ms));
  while (boosterDayKey(new Date(ms - 60_000)) === today) ms -= 60_000;
  return ms;
}

describe("TCG : règles des doublons", () => {
  it("barème de recyclage du cahier : 1 / 5 / 20 / 100", () => {
    expect(RECYCLE_FRAGMENTS).toEqual({ COMMON: 1, RARE: 5, EPIC: 20, LEGENDARY: 100 });
    expect(recycleGain("EPIC", 3)).toBe(60);
  });

  it("fabrication à 10 fois le recyclage : 10 / 50 / 200 / 1 000", () => {
    expect(CRAFT_FRAGMENT_COST).toEqual({ COMMON: 10, RARE: 50, EPIC: 200, LEGENDARY: 1000 });
  });

  it("Mythique et Sommet : ni recyclables, ni fabricables, aucun barème", () => {
    for (const rarity of ["MYTHIC", "SUMMIT"] as const) {
      expect(isRecyclableRarity(rarity)).toBe(false);
      expect(isCraftableRarity(rarity)).toBe(false);
      expect(RECYCLE_FRAGMENTS[rarity]).toBeUndefined();
      expect(CRAFT_FRAGMENT_COST[rarity]).toBeUndefined();
    }
    for (const rarity of ["COMMON", "RARE", "EPIC", "LEGENDARY"] as const) {
      expect(isRecyclableRarity(rarity)).toBe(true);
      expect(isCraftableRarity(rarity)).toBe(true);
    }
    expect(RARITIES_WITHOUT_RECYCLING).toEqual(["MYTHIC", "SUMMIT"]);
    expect(RARITIES_NEVER_CRAFTABLE).toEqual(["MYTHIC", "SUMMIT"]);
    expect(RECYCLE_REFUSAL).toBe("Cette rareté ne peut pas encore être recyclée.");
  });

  it("fabrication : possible, rien ne manque (avec ou sans exclusives), fragments insuffisants", () => {
    const base = { rarity: "RARE" as const, missing: 3, missingExclusive: 2, fragments: 50 };
    expect(craftBlocker(base)).toBeNull();
    expect(craftBlocker({ ...base, fragments: 49 })).toEqual({ code: "insufficient_fragments", message: "Il te manque 1 fragment." });
    expect(craftBlocker({ ...base, fragments: 45 })?.message).toBe("Il te manque 5 fragments.");
    // Rien ne manque : cette raison passe avant les fragments.
    const nothing = "Il ne te manque aucune carte à fabriquer dans cette rareté de ce jeu.";
    expect(craftBlocker({ ...base, missing: 0, missingExclusive: 0, fragments: 0 })).toEqual({ code: "nothing_missing", message: nothing });
    expect(craftBlocker({ ...base, missing: 0, missingExclusive: 1 })?.message).toBe(`${nothing} Il te manque encore 1 carte exclusive de ce jeu, impossible à fabriquer.`);
    expect(craftBlocker({ ...base, missing: 0 })?.message).toBe(`${nothing} Il te manque encore 2 cartes exclusives de ce jeu, impossibles à fabriquer.`);
  });

  it("on garde toujours une copie", () => {
    expect([0, 1, 2, 5].map((quantity) => spareCopies(quantity))).toEqual([0, 0, 1, 4]);
  });

  it("carte exclusive : metadata.exclusive === true seulement", () => {
    expect(isExclusiveCard({ exclusive: true })).toBe(true);
    for (const value of [{}, { exclusive: "true" }, { exclusive: false }, null, [], "x", 3]) expect(isExclusiveCard(value)).toBe(false);
  });

  it("plafond de 3 échanges par jour civil Paris : la fenêtre change à minuit Paris, pas à minuit UTC", () => {
    expect(TRADE_DAILY_CAP).toBe(3);
    const midnight = lastParisMidnightMs(Date.now());
    const before = midnight - 30 * 60_000;
    const after = midnight + 30 * 60_000;
    expect(boosterDayKey(new Date(before))).not.toBe(boosterDayKey(new Date(after)));
    // Avant l'ancienne règle (jour UTC), ces deux instants tombaient dans la même fenêtre : minuit Paris est à 22 h ou 23 h UTC.
    expect(tradeWindowStart(before).getTime()).toBeLessThan(tradeWindowStart(after).getTime());
    // Deux instants du même jour Paris, à 20 h d'écart, partagent la fenêtre.
    expect(tradeWindowStart(after).getTime()).toBe(tradeWindowStart(after + 20 * 3600_000).getTime());
    expect(tradeWindowStart(after).getTime()).toBe(tradeWindowStart(midnight + 60_000).getTime());
  });
});
