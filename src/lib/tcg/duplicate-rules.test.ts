import { describe, expect, it } from "vitest";
import {
  CRAFT_FRAGMENT_COST,
  RECYCLE_FRAGMENTS,
  TRADE_DAILY_CAP,
  TRADE_WINDOW_MS,
  isExclusiveCard,
  recycleGain,
  spareCopies,
  tradeWindowStart,
} from "@/lib/tcg/duplicate-rules";

describe("TCG : règles des doublons", () => {
  it("barème de recyclage du cahier : 1 / 5 / 20 / 100", () => {
    expect(RECYCLE_FRAGMENTS).toEqual({ COMMON: 1, RARE: 5, EPIC: 20, LEGENDARY: 100 });
    expect(recycleGain("EPIC", 3)).toBe(60);
  });

  it("fabrication à 10 fois le recyclage : 10 / 50 / 200 / 1 000", () => {
    expect(CRAFT_FRAGMENT_COST).toEqual({ COMMON: 10, RARE: 50, EPIC: 200, LEGENDARY: 1000 });
  });

  it("on garde toujours une copie", () => {
    expect([0, 1, 2, 5].map(spareCopies)).toEqual([0, 0, 1, 4]);
  });

  it("carte exclusive : metadata.exclusive === true seulement", () => {
    expect(isExclusiveCard({ exclusive: true })).toBe(true);
    for (const value of [{}, { exclusive: "true" }, { exclusive: false }, null, [], "x", 3]) expect(isExclusiveCard(value)).toBe(false);
  });

  it("plafond de 3 échanges par fenêtre de 24 h alignée", () => {
    expect(TRADE_DAILY_CAP).toBe(3);
    const t = Date.UTC(2027, 0, 5, 13, 0, 0);
    expect(tradeWindowStart(t).toISOString()).toBe("2027-01-05T00:00:00.000Z");
    expect(tradeWindowStart(t + TRADE_WINDOW_MS).toISOString()).toBe("2027-01-06T00:00:00.000Z");
  });
});
