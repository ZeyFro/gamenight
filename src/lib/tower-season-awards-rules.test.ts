import { describe, expect, it } from "vitest";
import { getTowerSchoolSeason } from "./tower-challenge-seasons";
import {
  activeTowerAwards, buildTowerSeasonAwards, isRewardableTowerSeason, isTowerSeasonAwardsEnabled, nextTowerSeason, shouldDelayTowerAwards,
  TOWER_AWARD_APPEAL_MAX_DELAY_MS, TOWER_FIRST_AWARDED_SEASON_START, towerAwardExpiry, towerAwardPresentation, towerSeasonBadge,
} from "./tower-season-awards-rules";

describe("distinctions saisonnières : règles pures", () => {
  it.each([undefined, "", "false", "TRUE", "1"])("drapeau %o : éteint", value => {
    expect(isTowerSeasonAwardsEnabled({ TOWER_SEASON_AWARDS_ENABLED: value })).toBe(false);
  });
  it("drapeau true : allumé", () => {
    expect(isTowerSeasonAwardsEnabled({ TOWER_SEASON_AWARDS_ENABLED: "true" })).toBe(true);
  });

  describe("durée = jusqu'à la fin de la saison suivante", () => {
    it.each([
      ["2027-02-10T12:00:00Z", "S2 · 2027"],
      ["2027-05-10T12:00:00Z", "Été · 2027"],
      ["2027-08-10T12:00:00Z", "S3 · 2027"],
      ["2027-11-10T12:00:00Z", "S1 · 2027-2028"],
    ])("après la saison de %s vient %s", (date, expected) => {
      expect(nextTowerSeason(getTowerSchoolSeason(new Date(date))).name).toBe(expected);
    });
    it("expire à la fin (exclusive) de la saison suivante", () => {
      const s1 = getTowerSchoolSeason(new Date("2027-02-10T12:00:00Z"));
      expect(towerAwardExpiry(s1).getTime()).toBe(getTowerSchoolSeason(new Date("2027-05-10T12:00:00Z")).endAt.getTime());
    });
  });

  it("présente un titre et un cadre par place du podium, et refuse une autre place", () => {
    expect(towerAwardPresentation(1, "S1 · 2027")).toMatchObject({ title: "Champion · S1 · 2027", frameColorName: "or" });
    expect(towerAwardPresentation(2, "S1 · 2027").title).toBe("Vice-champion · S1 · 2027");
    expect(towerAwardPresentation(3, "S1 · 2027").frameColorName).toBe("bronze");
    expect(() => towerAwardPresentation(4, "x")).toThrow(RangeError);
    expect(() => towerAwardPresentation(0, "x")).toThrow(RangeError);
  });

  it("attribue le podium, ex æquo compris, et rien au-delà de la 3e place", () => {
    const drafts = buildTowerSeasonAwards([
      { startRank: 1, members: [{ userId: "a" }, { userId: "b" }] },
      { startRank: 3, members: [{ userId: "c" }, { userId: "d" }] },
      { startRank: 5, members: [{ userId: "e" }] },
    ]);
    expect(drafts).toEqual([{ userId: "a", place: 1 }, { userId: "b", place: 1 }, { userId: "c", place: 3 }, { userId: "d", place: 3 }]);
    expect(buildTowerSeasonAwards([])).toEqual([]);
  });

  it("retarde l'attribution tant qu'une contestation est ouverte sur la saison (Q7), 7 jours au plus après la fin", () => {
    const seasonEndAt = new Date("2027-03-31T22:00:00Z");
    const justAfter = new Date(seasonEndAt.getTime() + 60_000);
    const limit = new Date(seasonEndAt.getTime() + TOWER_AWARD_APPEAL_MAX_DELAY_MS);
    expect(TOWER_AWARD_APPEAL_MAX_DELAY_MS).toBe(7 * 86_400_000);
    expect(shouldDelayTowerAwards({ openAppealsInSeason: 0, seasonEndAt, current: justAfter })).toBe(false);
    expect(shouldDelayTowerAwards({ openAppealsInSeason: 1, seasonEndAt, current: justAfter })).toBe(true);
    expect(shouldDelayTowerAwards({ openAppealsInSeason: 1, seasonEndAt, current: new Date(limit.getTime() - 1) })).toBe(true);
    expect(shouldDelayTowerAwards({ openAppealsInSeason: 1, seasonEndAt, current: limit })).toBe(false);
  });

  it("garde de lancement : S1 · 2026-2027 est la première saison récompensée, jamais S3 · 2026", () => {
    const s3 = getTowerSchoolSeason(new Date("2026-10-15T12:00:00Z"));
    const s1 = getTowerSchoolSeason(new Date("2027-01-15T12:00:00Z"));
    expect(s3.name).toBe("S3 · 2026");
    expect(s1.name).toBe("S1 · 2026-2027");
    expect(TOWER_FIRST_AWARDED_SEASON_START.toISOString()).toBe("2026-11-30T23:00:00.000Z");
    expect(isRewardableTowerSeason(s3)).toBe(false);
    expect(isRewardableTowerSeason(s1)).toBe(true);
    expect(isRewardableTowerSeason(getTowerSchoolSeason(new Date("2027-05-15T12:00:00Z")))).toBe(true);
  });

  it("badge de saison à vie par place, et refus d'une autre place", () => {
    expect(towerSeasonBadge(1, "S1 · 2026-2027")).toEqual({ emoji: "🥇", label: "Champion · S1 · 2026-2027" });
    expect(towerSeasonBadge(2, "S1 · 2026-2027").emoji).toBe("🥈");
    expect(towerSeasonBadge(3, "S1 · 2026-2027").label).toBe("Podium · S1 · 2026-2027");
    expect(() => towerSeasonBadge(4, "x")).toThrow(RangeError);
  });

  it("ne garde que les distinctions encore valables (fin exclusive), la plus haute place d'abord", () => {
    const now = new Date("2027-05-01T00:00:00Z");
    const list = [
      { place: 3, seasonName: "a", expiresAt: new Date("2027-07-01T00:00:00Z") },
      { place: 1, seasonName: "b", expiresAt: new Date("2027-05-01T00:00:00Z") },
      { place: 2, seasonName: "c", expiresAt: new Date("2027-09-01T00:00:00Z") },
      { place: 1, seasonName: "d", expiresAt: new Date("2027-05-01T00:00:01Z") },
    ];
    expect(activeTowerAwards(list, now).map(award => award.seasonName)).toEqual(["d", "c", "a"]);
  });
});
