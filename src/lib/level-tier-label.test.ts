import { describe, expect, it } from "vitest";
import { levelTierLabel } from "@/lib/level-tier-label";
import { RANKS } from "@/lib/xp";

describe("levelTierLabel", () => {
  it("affiche « Niveau <n> · <palier> »", () => {
    expect(levelTierLabel(3)).toBe("Niveau 3 · Bronze");
    expect(levelTierLabel(4)).toBe("Niveau 4 · Argent");
  });

  it("change de palier exactement au niveau minimal de chaque rang", () => {
    for (const rank of RANKS) {
      expect(levelTierLabel(rank.minLevel)).toBe(`Niveau ${rank.minLevel} · ${rank.name}`);
      if (rank.minLevel > 1) {
        const before = levelTierLabel(rank.minLevel - 1);
        expect(before.endsWith(` · ${rank.name}`)).toBe(false);
      }
    }
  });
});
