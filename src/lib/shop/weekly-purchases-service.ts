import { prisma } from "@/lib/prisma";
import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";
import { isShopRotationEnabled, weeklyPurchaseLimit } from "./config";
import type { ShopOfferKind } from "./rotation-rules";
import { getShopWeek } from "./rotation-week";

/**
 * Achats d'un membre pour la semaine COURANTE de la boutique tournante (V03) : LECTURE SEULE, ne publie rien. À lire après
 * `getShopRotation`, qui publie la semaine : sans offre publiée, la liste est vide. Éteint (`SHOP_ROTATION_ENABLED`), aucune lecture.
 */

export interface WeeklyPurchase {
  offerId: string;
  itemId: string;
  kind: ShopOfferKind;
  /** Exemplaires achetés cette semaine : valeur à afficher, puis à transmettre à `purchaseShopOffer` (`alreadyPurchased`). */
  purchased: number;
  /** Exemplaires permis par semaine. */
  limit: number;
}

export type WeeklyPurchases = { enabled: false; items: [] } | { enabled: true; weekKey: string; items: WeeklyPurchase[] };

/** Une entrée par offre publiée cette semaine, y compris jamais achetée (`purchased: 0`). Un cosmétique acquis hors rotation compte 0 : sa possession se lit dans `getShopInventory`. */
export async function getWeeklyPurchases(userId: string, communityId: string, now: Date = new Date()): Promise<WeeklyPurchases> {
  if (!isShopRotationEnabled()) return { enabled: false, items: [] };
  const { weekKey } = getShopWeek(now);
  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const [offers, purchases] = await Promise.all([
    prisma.shopOffer.findMany({ where: { weekKey }, orderBy: [{ position: "asc" }, { itemId: "asc" }], select: { id: true, itemId: true, kind: true } }),
    scopedDb.shopPurchase.findMany({ where: { communityId, userId, weekKey }, select: { itemId: true, quantity: true } }),
  ]);
  const quantities = new Map(purchases.map((row) => [row.itemId, row.quantity]));
  return {
    enabled: true,
    weekKey,
    items: offers.map((offer) => {
      const kind = offer.kind as ShopOfferKind;
      return { offerId: offer.id, itemId: offer.itemId, kind, purchased: quantities.get(offer.itemId) ?? 0, limit: weeklyPurchaseLimit(kind) };
    }),
  };
}
