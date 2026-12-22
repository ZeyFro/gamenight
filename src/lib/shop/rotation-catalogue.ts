import { profileShopItems, type ProfileCosmeticKind } from "@/lib/profile-cosmetics";
import { BOOSTER_XP_PRICE } from "@/lib/tcg/booster-rules";
import { XP_SHOP_ITEMS, type CosmeticKind } from "@/lib/xp-shop";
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

/** Réserve du tirage : tous les cosmétiques vendus par la boutique permanente, au prix du code. */
export const SHOP_COSMETIC_POOL: readonly ShopCosmetic[] = [...XP_SHOP_ITEMS, ...profileShopItems()].map(({ id, kind, price }) => ({ id, kind, price }));

const COSMETIC_PRICES = new Map(SHOP_COSMETIC_POOL.map((item) => [item.id, item.price]));

/** Vrai si `itemId` est un cosmétique vendable en boutique : mode SHOP du catalogue de profil, ou article de la boutique XP historique. */
export function isShopCosmeticId(itemId: string): boolean {
  return COSMETIC_PRICES.has(itemId);
}

/** Prix UNIQUE d'un article, le même que dans la boutique permanente ; `null` si le cosmétique n'est pas vendable. */
export function shopOfferPrice(kind: ShopOfferKind, itemId: string): number | null {
  if (kind === "BOOSTER") return BOOSTER_XP_PRICE;
  if (kind === "WEEKLY_CARD") return WEEKLY_CARD_PRICE_XP;
  return COSMETIC_PRICES.get(itemId) ?? null;
}
