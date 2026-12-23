import { profileRotationItems, type ProfileCosmeticKind } from "@/lib/profile-cosmetics";
import { BOOSTER_XP_PRICE } from "@/lib/tcg/booster-rules";
import { xpShopItemsForSale, type CosmeticKind } from "@/lib/xp-shop";
import { WEEKLY_CARD_PRICE_XP } from "./config";
import type { ShopOfferInput, ShopOfferKind } from "./rotation-rules";

/**
 * SEMAINES SAISIES À LA MAIN de la boutique tournante (V03). VIDE = toutes les semaines sont remplies automatiquement (`rotation-draw.ts`).
 * Une semaine présente ici remplace TOUTE la semaine automatique, sans complément (ni booster ni carte ajoutés). Elle doit être en ligne
 * AVANT le lundi : une semaine publiée ne change plus. Mode d'emploi : docs/BOUTIQUE_ROTATION.md.
 * Une offre = { weekKey « AAAA-Www » (semaine ISO Europe/Paris), kind, itemId, position }, SANS prix (`shopOfferPrice`).
 * Le test `rotation-catalogue.test.ts` valide ce fichier à chaque exécution.
 */
export const SHOP_ROTATION_CATALOGUE: readonly ShopOfferInput[] = [];

export interface ShopCosmetic {
  id: string;
  kind: CosmeticKind | ProfileCosmeticKind;
  price: number;
}

/** Types jamais proposés par la boutique tournante, même si un article de ce type est ajouté un jour au catalogue : les joueurs importent leur bannière (décision de Maxime). */
const EXCLUDED_KINDS: ReadonlySet<ShopCosmetic["kind"]> = new Set(["BANNER_FX"]);

/** Réserve tirée d'une liste d'articles en vente : écarte les types exclus. */
export function toShopCosmeticPool(items: readonly ShopCosmetic[]): ShopCosmetic[] {
  return items.filter((item) => !EXCLUDED_KINDS.has(item.kind)).map(({ id, kind, price }) => ({ id, kind, price }));
}

/** Réserve du tirage : les cosmétiques vendus par la boutique permanente et les auras de boutique, au prix du code, sauf les types exclus. */
export const SHOP_COSMETIC_POOL: readonly ShopCosmetic[] = toShopCosmeticPool([...xpShopItemsForSale(), ...profileRotationItems()]);

const COSMETIC_PRICES = new Map(SHOP_COSMETIC_POOL.map((item) => [item.id, item.price]));

/** Vrai si `itemId` est un cosmétique vendable en boutique tournante : en vente (profil ou historique, auras comprises) et d'un type non exclu (jamais une bannière, un cadre retiré ni une aura à gagner). */
export function isShopCosmeticId(itemId: string): boolean {
  return COSMETIC_PRICES.has(itemId);
}

/** Prix UNIQUE d'un article, le même que dans la boutique permanente ; `null` si le cosmétique n'est pas vendable. */
export function shopOfferPrice(kind: ShopOfferKind, itemId: string): number | null {
  if (kind === "BOOSTER") return BOOSTER_XP_PRICE;
  if (kind === "WEEKLY_CARD") return WEEKLY_CARD_PRICE_XP;
  return COSMETIC_PRICES.get(itemId) ?? null;
}
