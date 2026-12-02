import { describe, expect, it } from "vitest";
import { buildPresentation, resolveOwnedIds } from "./profile-customization";
import { PROFILE_COSMETICS } from "./profile-cosmetics";

/**
 * D15 — quand le boost disparaît, le cron `booster-sync` retire le rôle (déjà prouvé
 * en intégration par `booster-support.integration.test.ts`, cycle complet) et les
 * cosmétiques exclusifs doivent disparaître de l'affichage. Ce test prouve la seconde
 * moitié, celle qui décide de ce que le membre voit : plus de droit `booster`, donc plus
 * aucun élément exclusif possédé, donc plus rien à afficher — sans effacer le choix
 * enregistré, pour qu'il revienne si le boost revient.
 */
const NOW = new Date("2026-12-01T12:00:00.000Z");
const BOOSTER_IDS = PROFILE_COSMETICS.filter((item) => item.acquisition.mode === "BOOSTER").map((item) => item.id);

const unlockedBadges = new Map<string, { id: string; name: string; icon: string }>();

describe("D15 — les cosmétiques du soutien disparaissent avec le boost", () => {
  it("le catalogue contient bien des exclusifs booster (sinon le test ne prouverait rien)", () => {
    expect(BOOSTER_IDS.length).toBeGreaterThan(0);
  });

  it("boost actif : les exclusifs sont possédés", () => {
    const owned = resolveOwnedIds({ purchasedIds: [], entitlements: [], now: NOW, boosterActive: true });
    for (const id of BOOSTER_IDS) expect(owned.has(id)).toBe(true);
  });

  it("boost terminé : plus aucun exclusif possédé, même avec un historique d'achat", () => {
    const owned = resolveOwnedIds({ purchasedIds: BOOSTER_IDS, entitlements: [], now: NOW, boosterActive: false });
    for (const id of BOOSTER_IDS) expect(owned.has(id)).toBe(false);
  });

  it("le cadre « Soutien » sélectionné n'est plus rendu une fois le boost terminé, et revient ensuite", () => {
    const customization = { frameFxId: "frame-nitro" };
    const activeOwned = resolveOwnedIds({ purchasedIds: [], entitlements: [], now: NOW, boosterActive: true });
    const endedOwned = resolveOwnedIds({ purchasedIds: [], entitlements: [], now: NOW, boosterActive: false });

    const during = buildPresentation({ customization, owned: activeOwned, unlockedBadges, effectsEnabled: true, boosterActive: true });
    expect(during.frameFx?.id).toBe("frame-nitro");

    const after = buildPresentation({ customization, owned: endedOwned, unlockedBadges, effectsEnabled: true, boosterActive: false });
    expect(after.frameFx).toBeNull();

    // Le choix reste en base : dès que le boost revient, la présentation le réutilise.
    const again = buildPresentation({ customization, owned: activeOwned, unlockedBadges, effectsEnabled: true, boosterActive: true });
    expect(again.frameFx?.id).toBe("frame-nitro");
  });

  it("un droit `booster-support` BOOSTER actif suffit même sans ligne BoosterSupport (repli documenté C089)", () => {
    const owned = resolveOwnedIds({
      purchasedIds: [],
      entitlements: [{ key: "booster-support", source: "BOOSTER", startsAt: new Date("2026-11-01T00:00:00Z"), expiresAt: null, revokedAt: null }],
      now: NOW,
      boosterActive: false,
    });
    for (const id of BOOSTER_IDS) expect(owned.has(id)).toBe(true);
  });
});
