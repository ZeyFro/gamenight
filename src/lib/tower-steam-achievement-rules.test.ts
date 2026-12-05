import { describe, expect, it } from "vitest";
import {
  buildSteamAchievementChallengeTitle, buildSteamAchievementObjective, pickEligibleSteamAchievement,
  towerFloorsForAchievementRarity, TOWER_STEAM_ACHIEVEMENT_MAX_RARITY_PERCENT, TOWER_STEAM_ACHIEVEMENT_MIN_RARITY_PERCENT,
} from "@/lib/tower-steam-achievement-rules";
import { TOWER_CHALLENGE_TITLE_MAX } from "@/lib/tower-challenge-title";

const entry = (apiname: string, percent: number, name = apiname) => ({ apiname, name, description: "Objectif " + apiname, percent });

describe("pickEligibleSteamAchievement", () => {
  it("ne choisit jamais un succès déjà débloqué", () => {
    const entries = [entry("ACH_A", 20), entry("ACH_B", 22)];
    const picked = pickEligibleSteamAchievement(entries, new Set(["ACH_A"]));
    expect(picked?.apiname).toBe("ACH_B");
  });

  it("exclut toute rareté hors de 5 à 50 %", () => {
    const entries = [entry("TOO_RARE", 2), entry("TOO_COMMON", 80), entry("OK", 30)];
    const picked = pickEligibleSteamAchievement(entries, new Set());
    expect(picked?.apiname).toBe("OK");
  });

  it("préfère le succès le plus proche de 25 % de rareté", () => {
    const entries = [entry("FAR", 49), entry("CLOSE", 24), entry("ALSO_FAR", 6)];
    const picked = pickEligibleSteamAchievement(entries, new Set());
    expect(picked?.apiname).toBe("CLOSE");
  });

  it("renvoie null si rien n'est éligible", () => {
    expect(pickEligibleSteamAchievement([entry("A", 90)], new Set())).toBeNull();
    expect(pickEligibleSteamAchievement([], new Set())).toBeNull();
  });

  it("borne de rareté incluse (5 % et 50 % éligibles)", () => {
    expect(pickEligibleSteamAchievement([entry("MIN", TOWER_STEAM_ACHIEVEMENT_MIN_RARITY_PERCENT)], new Set())?.apiname).toBe("MIN");
    expect(pickEligibleSteamAchievement([entry("MAX", TOWER_STEAM_ACHIEVEMENT_MAX_RARITY_PERCENT)], new Set())?.apiname).toBe("MAX");
  });
});

describe("towerFloorsForAchievementRarity", () => {
  it("applique les paliers documentés", () => {
    expect(towerFloorsForAchievementRarity(40)).toBe(1);
    expect(towerFloorsForAchievementRarity(30)).toBe(2);
    expect(towerFloorsForAchievementRarity(10)).toBe(2);
    expect(towerFloorsForAchievementRarity(9)).toBe(3);
    expect(towerFloorsForAchievementRarity(5)).toBe(3);
  });
});

describe("buildSteamAchievementChallengeTitle", () => {
  it("forme exacte « Débloque le succès « <nom> » »", () => {
    expect(buildSteamAchievementChallengeTitle("Maître du jardin")).toBe("Débloque le succès « Maître du jardin »");
  });

  it("tient dans la limite, tronque le nom si besoin", () => {
    const title = buildSteamAchievementChallengeTitle("Un nom de succès absolument interminable qui dépasse toute limite raisonnable");
    expect(title.length).toBeLessThanOrEqual(TOWER_CHALLENGE_TITLE_MAX);
    expect(title.startsWith("Débloque le succès « ")).toBe(true);
    expect(title.endsWith(" »")).toBe(true);
  });
});

describe("buildSteamAchievementObjective", () => {
  it("renvoie la description telle que fournie par Steam", () => {
    expect(buildSteamAchievementObjective("Récolte 100 citrouilles.")).toBe("Récolte 100 citrouilles.");
  });

  it("n'est jamais vide, même sans description Steam", () => {
    expect(buildSteamAchievementObjective("")).toBe("Débloque ce succès Steam.");
    expect(buildSteamAchievementObjective("   ")).toBe("Débloque ce succès Steam.");
  });
});
