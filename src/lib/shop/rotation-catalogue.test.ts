import { describe, expect, it, vi } from "vitest";

// L'import du catalogue tire `xp-shop` (donc Prisma) : aucune base n'est utilisée ici.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { PROFILE_COSMETICS } from "@/lib/profile-cosmetics";
import { AURAS } from "@/lib/auras";
import { XP_SHOP_ITEMS } from "@/lib/xp-shop";
import { isShopCosmeticId, SHOP_COSMETIC_POOL, SHOP_ROTATION_CATALOGUE, shopOfferPrice, toShopCosmeticPool } from "./rotation-catalogue";
import { validateShopCatalogue, type ShopOfferInput } from "./rotation-rules";

const ctx = { isShopCosmetic: isShopCosmeticId };
const offer = (o: Partial<ShopOfferInput> & Pick<ShopOfferInput, "itemId" | "kind">): ShopOfferInput => ({ weekKey: "2027-W01", position: 0, ...o });
const shopCosmeticId = PROFILE_COSMETICS.find((c) => c.acquisition.mode === "SHOP")!.id;
const earnedCosmeticId = PROFILE_COSMETICS.find((c) => c.acquisition.mode === "EARNED")!.id;

describe("catalogue de rotation réel", () => {
  it("est valide (vide pour l'instant : toutes les semaines sont automatiques)", () => {
    expect(validateShopCatalogue(SHOP_ROTATION_CATALOGUE, ctx)).toEqual([]);
    expect(SHOP_ROTATION_CATALOGUE).toHaveLength(0);
  });
});

describe("isShopCosmeticId", () => {
  it("accepte le mode SHOP et la boutique XP historique, refuse le reste", () => {
    expect(isShopCosmeticId(shopCosmeticId)).toBe(true);
    expect(isShopCosmeticId(XP_SHOP_ITEMS[0].id)).toBe(true);
    expect(isShopCosmeticId(earnedCosmeticId)).toBe(false);
    expect(isShopCosmeticId("inconnu")).toBe(false);
  });
});

describe("aucune bannière (décision de Maxime)", () => {
  it("la réserve n'en contient pas, même si une bannière en vente est ajoutée au catalogue plus tard", () => {
    expect(SHOP_COSMETIC_POOL.filter((item) => item.kind === "BANNER_FX")).toEqual([]);
    const later = toShopCosmeticPool([{ id: "banner-future", kind: "BANNER_FX", price: 500 }, { id: "fx-future", kind: "EFFECT", price: 500 }]);
    expect(later).toEqual([{ id: "fx-future", kind: "EFFECT", price: 500 }]);
  });

  it.each(["banner-aurora", "banner-nebula", "banner-season"])("%s : saisie manuelle refusée, sans prix", (itemId) => {
    expect(isShopCosmeticId(itemId)).toBe(false);
    expect(shopOfferPrice("COSMETIC", itemId)).toBeNull();
    expect(validateShopCatalogue([offer({ kind: "COSMETIC", itemId })], ctx).join()).toMatch(/non vendable en boutique/);
  });
});

describe("cadres retirés et auras à gagner (décision de Maxime)", () => {
  const forbidden = ["frame-pulse", "frame-orbit", "frame-nebula", "frame-solar", "frame-champion", "frame-nitro", ...AURAS.filter((aura) => aura.source !== "SHOP").map((aura) => aura.id)];
  it.each(forbidden)("%s : hors réserve, saisie manuelle refusée, sans prix", (itemId) => {
    expect(SHOP_COSMETIC_POOL.some((item) => item.id === itemId)).toBe(false);
    expect(shopOfferPrice("COSMETIC", itemId)).toBeNull();
    expect(validateShopCatalogue([offer({ kind: "COSMETIC", itemId })], ctx).join()).toMatch(/non vendable en boutique/);
  });

  it("le Sommet fait partie des interdits et les auras de boutique sont vendables au prix de leur rareté", () => {
    expect(forbidden).toContain("aura-singularite");
    expect(SHOP_COSMETIC_POOL.filter((item) => item.id.startsWith("aura-"))).toHaveLength(18);
    expect(shopOfferPrice("COSMETIC", "aura-aube")).toBe(400);
    expect(shopOfferPrice("COSMETIC", "aura-vitrail")).toBe(1_000);
  });
});

describe("validateShopCatalogue (jeux de données fictifs)", () => {
  it("accepte une semaine complète valide", () => {
    const data = [
      offer({ kind: "COSMETIC", itemId: shopCosmeticId, position: 0 }),
      offer({ kind: "COSMETIC", itemId: XP_SHOP_ITEMS[0].id, position: 1 }),
      offer({ kind: "BOOSTER", itemId: "tcg-booster", position: 2 }),
      offer({ kind: "WEEKLY_CARD", itemId: "carte-fictive", position: 3 }),
    ];
    expect(validateShopCatalogue(data, ctx)).toEqual([]);
  });

  it("refuse un cosmétique inconnu ou non vendable en boutique", () => {
    expect(validateShopCatalogue([offer({ kind: "COSMETIC", itemId: "inconnu" })], ctx)).toHaveLength(1);
    expect(validateShopCatalogue([offer({ kind: "COSMETIC", itemId: earnedCosmeticId })], ctx)).toHaveLength(1);
  });

  it("un booster a pour itemId fixe « tcg-booster »", () => {
    expect(validateShopCatalogue([offer({ kind: "BOOSTER", itemId: "autre" })], ctx)).toHaveLength(1);
  });

  it("au plus UNE carte de la semaine par semaine, mais une par semaine différente est permise", () => {
    const two = [offer({ kind: "WEEKLY_CARD", itemId: "a", position: 0 }), offer({ kind: "WEEKLY_CARD", itemId: "b", position: 1 })];
    expect(validateShopCatalogue(two, ctx).join()).toMatch(/carte de la semaine/);
    const twoWeeks = [offer({ kind: "WEEKLY_CARD", itemId: "a" }), offer({ kind: "WEEKLY_CARD", itemId: "b", weekKey: "2027-W02" })];
    expect(validateShopCatalogue(twoWeeks, ctx)).toEqual([]);
  });

  it("refuse tout type d'offre inconnu (pas de vente de carte à l'unité hors carte de la semaine)", () => {
    const bad = [{ ...offer({ kind: "COSMETIC", itemId: shopCosmeticId }), kind: "CARD" } as unknown as ShopOfferInput];
    expect(validateShopCatalogue(bad, ctx).join()).toMatch(/type d'offre inconnu/);
  });

  it("refuse un doublon d'itemId ou de position dans une semaine, accepte le même itemId une autre semaine", () => {
    const dupItem = [offer({ kind: "BOOSTER", itemId: "tcg-booster", position: 0 }), offer({ kind: "BOOSTER", itemId: "tcg-booster", position: 1 })];
    expect(validateShopCatalogue(dupItem, ctx).join()).toMatch(/itemId en double/);
    const dupPos = [offer({ kind: "BOOSTER", itemId: "tcg-booster", position: 0 }), offer({ kind: "COSMETIC", itemId: shopCosmeticId, position: 0 })];
    expect(validateShopCatalogue(dupPos, ctx).join()).toMatch(/position 0 en double/);
    const otherWeek = [offer({ kind: "BOOSTER", itemId: "tcg-booster" }), offer({ kind: "BOOSTER", itemId: "tcg-booster", weekKey: "2027-W02" })];
    expect(validateShopCatalogue(otherWeek, ctx)).toEqual([]);
  });

  it("weekKey bien formée", () => {
    for (const weekKey of ["2027-W1", "2027-W00", "2027-W54", "2027-01", "27-W01", "2027-w01", ""]) {
      expect(validateShopCatalogue([offer({ kind: "BOOSTER", itemId: "tcg-booster", weekKey })], ctx).join(), weekKey).toMatch(/clé de semaine/);
    }
    expect(validateShopCatalogue([offer({ kind: "BOOSTER", itemId: "tcg-booster", weekKey: "2026-W53" })], ctx)).toEqual([]);
  });

  it("carte de la semaine : code jusqu'à 80 caractères ; les autres itemId jusqu'à 64", () => {
    expect(validateShopCatalogue([offer({ kind: "WEEKLY_CARD", itemId: "c".repeat(80) })], ctx)).toEqual([]);
    expect(validateShopCatalogue([offer({ kind: "WEEKLY_CARD", itemId: "c".repeat(81) })], ctx).join()).toMatch(/trop long/);
    expect(validateShopCatalogue([offer({ kind: "COSMETIC", itemId: "c".repeat(65) })], ctx).join()).toMatch(/trop long/);
  });

  it("position entière ≥ 0 et itemId non vide", () => {
    expect(validateShopCatalogue([offer({ kind: "BOOSTER", itemId: "tcg-booster", position: -1 })], ctx).length).toBeGreaterThan(0);
    expect(validateShopCatalogue([offer({ kind: "WEEKLY_CARD", itemId: "" })], ctx).length).toBeGreaterThan(0);
  });
});
