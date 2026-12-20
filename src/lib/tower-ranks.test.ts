import { expect, it, vi } from "vitest";
import { compareTowerRanks, getTowerPersonalRank, nextTowerRankStep, TOWER_RANK_PRESENTATION } from "./tower-ranks";
vi.mock("./tower-config", () => ({ isTowerOwner: (id?: string) => id === "owner" }));

it.each([
  [0, 0, "Régulier"], [14, 5, "Régulier"], [15, 0, "Ranker"], [49, 5, "Ranker"],
  [50, 4, "Ranker"], [50, 5, "High Ranker"], [99, 5, "High Ranker"],
  [100, 0, "Irrégulier"], [174, 5, "Irrégulier"], [175, 0, "Examinateur"],
  [274, 5, "Examinateur"], [275, 0, "Gardien"], [399, 0, "Gardien"], [400, 0, "Grande Famille"],
] as const)("%i étages et %i défis donnent %s", (floor, count, rank) => {
  expect(getTowerPersonalRank(floor, count)).toBe(rank);
  expect(getTowerPersonalRank(BigInt(floor), count)).toBe(rank);
  const next = nextTowerRankStep(floor, count);
  if (next) expect(compareTowerRanks(next.rank, rank)).toBe(1);
  else expect(rank).toBe("Grande Famille");
});

it("réserve le titre au propriétaire indépendamment du score", () => {
  expect(getTowerPersonalRank(0, 0, { discordId: "owner" })).toBe("King of the Tower");
  expect(nextTowerRankStep(0, 0, { discordId: "owner" })).toBeNull();
  expect(getTowerPersonalRank(BigInt("9999999999999999999"), 10, { discordId: "admin" })).toBe("Grande Famille");
});
it("indique les étages et les défis restants", () => {
  expect(nextTowerRankStep(15, 2)).toEqual({ rank: "High Ranker", floorsMissing: "35", challengesMissing: 3 });
  expect(nextTowerRankStep(70, 4)).toEqual({ rank: "High Ranker", floorsMissing: "0", challengesMissing: 1 });
  expect(nextTowerRankStep(175, 0)).toEqual({ rank: "Gardien", floorsMissing: "100", challengesMissing: 0 });
});
it("rejette les entrées invalides et ne confère aucun droit", () => {
  expect(() => getTowerPersonalRank(-1, 0)).toThrow(RangeError);
  expect(() => nextTowerRankStep(10, 1.5)).toThrow(RangeError);
  expect(() => compareTowerRanks("Ranker", "toString" as never)).toThrow(RangeError);
  for (const value of Object.values(TOWER_RANK_PRESENTATION)) expect(Object.keys(value).sort()).toEqual(["colorName", "hex"]);
});
