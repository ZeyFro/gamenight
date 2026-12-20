import { describe, expect, it } from "vitest";
import { formatAffinityPercent } from "./pote-affinity-format";

describe("formatAffinityPercent", () => {
  it("1 jeu commun sur 251 : « < 1 % » (pas « 0 % »)", () => {
    expect(formatAffinityPercent(1, 251)).toBe("< 1 %");
  });
  it("aucun jeu en commun ou aucun jeu : « 0 % »", () => {
    expect(formatAffinityPercent(0, 251)).toBe("0 %");
    expect(formatAffinityPercent(0, 0)).toBe("0 %");
  });
  it("1 % exact et arrondi à 1 % : « 1 % »", () => {
    expect(formatAffinityPercent(1, 100)).toBe("1 %");
    expect(formatAffinityPercent(1, 200)).toBe("1 %"); // 0,5 % arrondi à 1 comme le calcul
    expect(formatAffinityPercent(1, 201)).toBe("< 1 %");
  });
  it("≥ 99,5 % mais pas tout en commun : « 99 % », jamais « 100 % »", () => {
    expect(formatAffinityPercent(199, 200)).toBe("99 %");
    expect(formatAffinityPercent(250, 251)).toBe("99 %");
  });
  it("tout en commun : « 100 % »", () => {
    expect(formatAffinityPercent(7, 7)).toBe("100 %");
  });
  it("entier ordinaire et arrondi usuel", () => {
    expect(formatAffinityPercent(1, 2)).toBe("50 %");
    expect(formatAffinityPercent(1, 3)).toBe("33 %");
  });
});
