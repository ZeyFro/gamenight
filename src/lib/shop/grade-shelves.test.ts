import { afterEach, describe, expect, it, vi } from "vitest";
import { STUDIO_TABS } from "@/components/v6/cosmetic-rarity";
import { RANKS, xpForLevel } from "@/lib/xp";
import { closedShelf, closedShelfForItem, isGradeShelvesEnabled, SHELF_GRADES } from "./grade-shelves";

afterEach(() => vi.unstubAllEnvs());

describe("rayons par grade (V08)", () => {
  it("interrupteur : seul « true » allume ; éteint, tout est ouvert", () => {
    for (const value of [undefined, "", "1", "TRUE"]) expect(isGradeShelvesEnabled({ GRADE_SHELVES_ENABLED: value })).toBe(false);
    expect(isGradeShelvesEnabled({ GRADE_SHELVES_ENABLED: "true" })).toBe(true);
    vi.stubEnv("GRADE_SHELVES_ENABLED", "");
    expect(closedShelf("CARD_THEME", 0)).toBeNull();
  });

  it("six grades, six onglets, un de plus à chaque grade", () => {
    const grades = STUDIO_TABS.map((tab) => {
      const [grade, ...others] = new Set(tab.kinds.map((kind) => SHELF_GRADES[kind]));
      expect(others, tab.id).toEqual([]);
      return grade;
    });
    expect([...grades].sort()).toEqual(RANKS.map(({ name }) => name).sort());
  });

  it("le seuil est exact : un XP de moins ferme le rayon", () => {
    vi.stubEnv("GRADE_SHELVES_ENABLED", "true");
    expect(closedShelf("PROFILE_TITLE", 0)).toBeNull();
    expect(closedShelf("NAME_STYLE", xpForLevel(4) - 1)).toEqual({ grade: "Argent", level: 4 });
    expect(closedShelf("NAME_STYLE", xpForLevel(4))).toBeNull();
    expect(closedShelf("CARD_THEME", xpForLevel(60) - 1)).toEqual({ grade: "Légende", level: 60 });
    expect(closedShelf("CARD_THEME", xpForLevel(60))).toBeNull();
  });

  it("par article : anciens et actuels ; identifiant inconnu laissé aux autres contrôles", () => {
    vi.stubEnv("GRADE_SHELVES_ENABLED", "true");
    expect(closedShelfForItem("color-mint", 0)?.grade).toBe("Argent");
    expect(closedShelfForItem("font-arcade", 0)?.grade).toBe("Platine");
    expect(closedShelfForItem("title-strategist", 0)).toBeNull();
    expect(closedShelfForItem("n-importe-quoi", 0)).toBeNull();
  });
});
