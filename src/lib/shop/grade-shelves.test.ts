import { afterEach, describe, expect, it, vi } from "vitest";
import { STUDIO_TABS } from "@/components/v6/cosmetic-rarity";
import { xpForLevel } from "@/lib/xp";
import { closedShelf, closedShelfForItem, isGradeShelvesEnabled, SHELF_GRADES } from "./grade-shelves";

afterEach(() => vi.unstubAllEnvs());

describe("rayons par grade (V08)", () => {
  it("interrupteur : seul « true » allume ; éteint, tout est ouvert", () => {
    for (const value of [undefined, "", "1", "TRUE"]) expect(isGradeShelvesEnabled({ GRADE_SHELVES_ENABLED: value })).toBe(false);
    expect(isGradeShelvesEnabled({ GRADE_SHELVES_ENABLED: "true" })).toBe(true);
    vi.stubEnv("GRADE_SHELVES_ENABLED", "");
    expect(closedShelf("CARD_THEME", 0)).toBeNull();
  });

  it("les rayons de chaque grade ; Diamant et Légende n'en ouvrent aucun", () => {
    const shelves = STUDIO_TABS.map((tab) => {
      const [grade, ...others] = new Set(tab.kinds.map((kind) => SHELF_GRADES[kind]));
      expect(others, tab.id).toEqual([]);
      return [tab.id, grade];
    });
    expect(Object.fromEntries(shelves)).toEqual({ titres: "Bronze", pseudos: "Bronze", auras: "Argent", polices: "Or", effets: "Or", themes: "Platine" });
    expect([SHELF_GRADES.BANNER_FX, SHELF_GRADES.TITLE, SHELF_GRADES.COLOR, SHELF_GRADES.FRAME]).toEqual(["Platine", "Bronze", "Bronze", "Argent"]);
  });

  it("le seuil est exact : un XP de moins ferme le rayon", () => {
    vi.stubEnv("GRADE_SHELVES_ENABLED", "true");
    expect([closedShelf("PROFILE_TITLE", 0), closedShelf("NAME_STYLE", 0)]).toEqual([null, null]);
    for (const [kind, grade, level] of [["FRAME_FX", "Argent", 4], ["NAME_FONT", "Or", 10], ["CARD_THEME", "Platine", 20]] as const) {
      expect(closedShelf(kind, xpForLevel(level) - 1), kind).toEqual({ grade, level });
      expect(closedShelf(kind, xpForLevel(level)), kind).toBeNull();
    }
  });

  it("par article : anciens et actuels ; identifiant inconnu laissé aux autres contrôles", () => {
    vi.stubEnv("GRADE_SHELVES_ENABLED", "true");
    expect(closedShelfForItem("color-mint", 0)).toBeNull();
    expect(closedShelfForItem("aura-prisme", 0)?.grade).toBe("Argent");
    expect(closedShelfForItem("font-arcade", 0)?.grade).toBe("Or");
    expect(closedShelfForItem("title-strategist", 0)).toBeNull();
    expect(closedShelfForItem("n-importe-quoi", 0)).toBeNull();
  });
});
