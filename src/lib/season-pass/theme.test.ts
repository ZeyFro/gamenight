import { afterEach, describe, expect, it, vi } from "vitest";
import { getProfileCosmetic } from "@/lib/profile-cosmetics";
import { getPurchasableItem } from "@/lib/xp-shop";
import { isClosedReward } from "@/lib/reward-gates";
import { seasonPassRewards, SEASON_PASS_COSMETICS } from "./rules";
import { MANUAL_PIECES, parseManualPieces, seasonTheme, THEMED_SEASONS } from "./theme";

const cosmetics = (name: string) => seasonPassRewards({ name }).flatMap((reward) => (reward.kind === "COSMETIC" ? [reward.itemId] : []));
afterEach(() => vi.unstubAllEnvs());

describe("thème de saison du pass (S01)", () => {
  it("éteint : rien ne change, la saison sans pièce choisie reste vide", () => {
    expect(cosmetics("S2 · 2027")).toEqual([undefined, undefined, undefined]);
    expect(cosmetics("S1 · 2026-2027")).toEqual(Object.values(SEASON_PASS_COSMETICS["S1 · 2026-2027"]));
  });

  it("allumé : chaque saison à venir a son titre, sa bannière et son second titre, au catalogue et jamais en vente", () => {
    vi.stubEnv("SEASON_THEME_ENABLED", "true");
    for (const season of THEMED_SEASONS) {
      const theme = seasonTheme(season)!;
      expect(cosmetics(season), season).toEqual([10, 20, 30].map((tier) => theme.pieces[tier].id));
      for (const id of cosmetics(season)) {
        expect(getProfileCosmetic(id!), id).toBeDefined();
        expect(getPurchasableItem(id!), id).toBeNull();
        expect(id!.length).toBeLessThanOrEqual(64);
      }
    }
    expect(seasonTheme("S2 · 2027")!.name).toBe("Floraison");
  });

  it("une pièce de thème n'est annoncée que pendant sa saison, pass et thème allumés", () => {
    const item = getProfileCosmetic("theme-titre-floraison-2027")!;
    const during = new Date("2027-05-01T12:00:00Z");
    vi.stubEnv("SEASON_PASS_ENABLED", "true");
    expect(isClosedReward(item, during)).toBe(true);
    vi.stubEnv("SEASON_THEME_ENABLED", "true");
    expect(isClosedReward(item, during)).toBe(false);
    expect(isClosedReward(item, new Date("2027-08-01T12:00:00Z"))).toBe(true);
  });

  it("les pièces à la main existent au catalogue, ne sont pas en vente, et l'exemple du guide est valable", async () => {
    const { readFileSync } = await import("node:fs");
    const example = parseManualPieces(JSON.parse(/```json\n([\s\S]*?)```/.exec(readFileSync("docs/PASS_SAISON.md", "utf8"))![1]));
    for (const pieces of [...Object.values(MANUAL_PIECES), ...Object.values(example)]) {
      for (const id of Object.values(pieces)) {
        expect(getProfileCosmetic(id), id).toBeDefined();
        expect(getPurchasableItem(id), id).toBeNull();
      }
    }
    expect(() => parseManualPieces({ "S2 · 2027": { "11": "banner-season" } })).toThrow();
  });
});
