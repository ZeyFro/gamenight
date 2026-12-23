import { describe, expect, it } from "vitest";
import { getTowerSchoolSeason } from "@/lib/tower-challenge-seasons";
import { isSeasonPassEnabled } from "./config";
import { isGrantable, NO_ACTIVITY, pointsPerTier, reachedTier, rewardOfTier, SEASON_PASS_REWARDS, SEASON_PASS_TIERS, seasonPassPoints, seasonPassTiers } from "./rules";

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

  it("30 points par palier en S1, S2 et S3 (900 au total), 20 l'été (600)", () => {
    const days = ["2026-12-01", "2027-03-31", "2027-04-01", "2027-07-01", "2027-08-31", "2027-09-01"];
    expect(days.map((day) => pointsPerTier(getTowerSchoolSeason(new Date(day + "T12:00:00Z"))))).toEqual([30, 30, 30, 20, 20, 30]);
    expect([0, 29, 30, 59, 899, 900, 99_999].map((points) => reachedTier(points, 30))).toEqual([0, 0, 1, 1, 29, 30, 30]);
    expect([19, 20, 599, 600].map((points) => reachedTier(points, 20))).toEqual([0, 1, 29, 30]);
  });

  it("10 boosters, 10 fragments, 7 XP et 3 cosmétiques aux paliers 10, 20 et 30", () => {
    expect(SEASON_PASS_REWARDS).toHaveLength(SEASON_PASS_TIERS);
    const count = (kind: string) => SEASON_PASS_REWARDS.filter((reward) => reward.kind === kind).length;
    expect([count("BOOSTER"), count("FRAGMENTS"), count("XP"), count("COSMETIC")]).toEqual([10, 10, 7, 3]);
    expect([10, 20, 30].map((tier) => rewardOfTier(tier)?.kind)).toEqual(["COSMETIC", "COSMETIC", "COSMETIC"]);
    expect([0, 31, 1.5].map(rewardOfTier)).toEqual([null, null, null]);
  });

  it("totaux validés : 600 XP, 30 fragments communs, 150 rares, 200 épiques", () => {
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
    const tiers = seasonPassTiers(900, 30, new Set([1]), true);
    expect(tiers[0]).toMatchObject({ tier: 1, pointsRequired: 30, state: "CLAIMED" });
    expect(tiers[1].state).toBe("CLAIMABLE");
    expect(tiers.filter(({ state }) => state === "BLOCKED").map(({ tier }) => tier)).toEqual([10, 20, 30]);
    expect(seasonPassTiers(59, 30, new Set(), true).slice(0, 2).map(({ state }) => state)).toEqual(["CLAIMABLE", "LOCKED"]);
  });

  // Les chiffres du tableau de docs/PASS_SAISON.md : à mettre à jour ensemble.
  it.each([
    ["occasionnel", { dailyMissions: 3, weeklyMissions: 1, validatedSessions: 0.5, floors: 1 }, 100, [63, 42]],
    ["régulier", { dailyMissions: 8, weeklyMissions: 2, validatedSessions: 1, floors: 3 }, 240, [27, 18]],
    ["très actif", { dailyMissions: 21, weeklyMissions: 3, validatedSessions: 2, floors: 14 }, 660, [10, 7]],
  ])("équilibrage, joueur %s", (_, week, perWeek, daysToFinish) => {
    expect(seasonPassPoints(week)).toBe(perWeek);
    expect([30, 20].map((perTier) => Math.ceil((SEASON_PASS_TIERS * perTier * 7) / perWeek))).toEqual(daysToFinish);
    // Tous finissent, même l'été (62 jours) et même la saison la plus courte des trois autres (91 jours).
    expect([reachedTier((perWeek * 91) / 7, 30), reachedTier((perWeek * 62) / 7, 20)]).toEqual([30, 30]);
  });
});
