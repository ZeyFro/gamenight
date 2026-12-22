import { PROFILE_COSMETICS } from "@/lib/profile-cosmetics";
import { XP_SHOP_ITEMS } from "@/lib/xp-shop";
import type { ShopOfferInput } from "./rotation-rules";

/**
 * CATALOGUE DE LA BOUTIQUE TOURNANTE (V03) : la donnée à remplir, semaine par semaine. VIDE pour l'instant : aucun article,
 * AUCUN prix (les prix sont des questions ouvertes pour Maxime, docs/BOUTIQUE_ROTATION.md). Mode d'emploi : ce même fichier de docs.
 * Une offre = { weekKey « AAAA-Www » (semaine ISO Europe/Paris, lundi → dimanche), kind, itemId, priceXp, position }.
 * Le test `rotation-catalogue.test.ts` valide ce fichier à chaque exécution ; `syncRotationCatalogue()` le recopie en base.
 */
export const SHOP_ROTATION_CATALOGUE: readonly ShopOfferInput[] = [];

/** Vrai si `itemId` est un cosmétique vendable en boutique : mode SHOP du catalogue de profil, ou article de la boutique XP historique. */
export function isShopCosmeticId(itemId: string): boolean {
  return (
    PROFILE_COSMETICS.some((item) => item.id === itemId && item.acquisition.mode === "SHOP") ||
    XP_SHOP_ITEMS.some((item) => item.id === itemId)
  );
}
