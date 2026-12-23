import { describe, expect, it } from "vitest";
import { isSeasonPassEnabled } from "./config";
import { isGrantable, NO_ACTIVITY, POINTS_PER_TIER, reachedTier, rewardOfTier, SEASON_PASS_REWARDS, SEASON_PASS_TIERS, seasonPassPoints, seasonPassTiers } from "./rules";

describe("pass de saison : règles", () => {
  it.each([undefined, "", "TRUE", "1", " true"])("SEASON_PASS_ENABLED=%j : éteint", (value) => {
    expect(isSeasonPassEnabled({ SEASON_PASS_ENABLED: value })).toBe(false);
    expect(isSeasonPassEnabled({ SEASON_PASS_ENABLED: "true" })).toBe(true);
  });

  it("points : mission du jour 10, de la semaine 30, soirée validée 40, étage 20", () => {
    expect(seasonPassPoints(NO_ACTIVITY)).toBe(0);
    expect(seasonPassPoints({ ...NO_ACTIVITY, dailyMissions: 1 })).toBe(10);
    expect(seasonPassPoints({ ...NO_ACTIVITY, weeklyMissions: 1 })).toBe(30);
    expect(seasonPassPoints({ ...NO_ACTIVITY, validatedSessions: 1 })).toBe(40);
    expect(seasonPassPoints({ ...NO_ACTIVITY, floors: 1 })).toBe(20);
    expect(seasonPassPoints({ dailyMissions: 2, weeklyMissions: 1, validatedSessions: 1, floors: 3 })).toBe(150);
  });

  it("30 paliers de 60 points, 1 800 au total, jamais au-delà", () => {
    expect(SEASON_PASS_TIERS * POINTS_PER_TIER).toBe(1_800);
    expect([0, 59, 60, 119, 1_799, 1_800, 99_999].map(reachedTier)).toEqual([0, 0, 1, 1, 29, 30, 30]);
  });

  it("10 boosters, 10 fragments, 7 XP et 3 cosmétiques aux paliers 10, 20 et 30", () => {
    expect(SEASON_PASS_REWARDS).toHaveLength(SEASON_PASS_TIERS);
    const count = (kind: string) => SEASON_PASS_REWARDS.filter((reward) => reward.kind === kind).length;
    expect([count("BOOSTER"), count("FRAGMENTS"), count("XP"), count("COSMETIC")]).toEqual([10, 10, 7, 3]);
    expect([10, 20, 30].map((tier) => rewardOfTier(tier)?.kind)).toEqual(["COSMETIC", "COSMETIC", "COSMETIC"]);
    expect([0, 31, 1.5].map(rewardOfTier)).toEqual([null, null, null]);
  });

  it("totaux proposés : 600 XP, 30 fragments communs, 150 rares, 200 épiques", () => {
    const totals: Record<string, number> = {};
    for (const reward of SEASON_PASS_REWARDS) {
      const key = reward.kind === "FRAGMENTS" ? reward.rarity : reward.kind;
      if (reward.kind !== "COSMETIC") totals[key] = (totals[key] ?? 0) + reward.amount;
    }
    expect(totals).toEqual({ BOOSTER: 10, XP: 600, COMMON: 30, RARE: 150, EPIC: 200 });
  });

  it("cosmétique toujours bloqué ; boosters et fragments attendent le jeu de cartes", () => {
    expect(isGrantable({ kind: "COSMETIC" }, true)).toBe(false);
    expect(isGrantable({ kind: "BOOSTER", amount: 1 }, false)).toBe(false);
    expect(isGrantable({ kind: "XP", amount: 50 }, false)).toBe(true);
    const tiers = seasonPassTiers(1_800, new Set([1]), true);
    expect(tiers[0]).toMatchObject({ tier: 1, pointsRequired: 60, state: "CLAIMED" });
    expect(tiers[1].state).toBe("CLAIMABLE");
    expect(tiers.filter(({ state }) => state === "BLOCKED").map(({ tier }) => tier)).toEqual([10, 20, 30]);
    expect(seasonPassTiers(119, new Set(), true).slice(0, 2).map(({ state }) => state)).toEqual(["CLAIMABLE", "LOCKED"]);
  });

  // Les chiffres du tableau de docs/PASS_SAISON.md : à mettre à jour ensemble.
  it.each([
    ["occasionnel", { dailyMissions: 3, weeklyMissions: 1, validatedSessions: 0.5, floors: 1 }, 100, [28, 21, 14]],
    ["régulier", { dailyMissions: 8, weeklyMissions: 2, validatedSessions: 1, floors: 3 }, 240, [30, 30, 30]],
    ["très actif", { dailyMissions: 21, weeklyMissions: 3, validatedSessions: 2, floors: 14 }, 660, [30, 30, 30]],
  ])("équilibrage, joueur %s", (_, week, perWeek, tiers) => {
    expect(seasonPassPoints(week)).toBe(perWeek);
    expect([121, 91, 62].map((days) => reachedTier((perWeek * days) / 7))).toEqual(tiers);
  });
});
