import { prisma } from "@/lib/prisma";
import { isShopRotationEnabled } from "./config";
import { SHOP_ROTATION_CATALOGUE } from "./rotation-catalogue";
import type { ShopOfferInput, ShopOfferKind } from "./rotation-rules";
import { getNextShopWeek, getShopWeek } from "./rotation-week";

/**
 * Service de lecture de la boutique tournante (V03, PR A). AUCUNE route, AUCUN cron, aucun appel automatique : `syncRotationCatalogue`
 * sera branché plus tard. Lecture seule hors synchronisation. Éteint (`SHOP_ROTATION_ENABLED`), rien n'est lu ni écrit.
 */

export interface ShopOfferView {
  /** Identifiant de la ligne `ShopOffer` : c'est lui que `purchaseShopOffer` attend. */
  id: string;
  weekKey: string;
  kind: ShopOfferKind;
  itemId: string;
  priceXp: number;
  position: number;
}

export type ShopRotation =
  | { enabled: false }
  | {
      enabled: true;
      current: { weekKey: string; endsAt: Date; msRemaining: number; offers: ShopOfferView[] };
      next: { weekKey: string; startsAt: Date; offers: ShopOfferView[] };
    };

/**
 * Recopie le fichier de données vers `ShopOffer` : upsert idempotent sur (weekKey, itemId), pour les semaines présentes seulement.
 * Ne supprime RIEN (une offre retirée du fichier reste en base : le retrait propre est une décision à part). Éteint : ne fait rien.
 */
export async function syncRotationCatalogue(
  catalogue: readonly ShopOfferInput[] = SHOP_ROTATION_CATALOGUE,
): Promise<{ enabled: boolean; upserted: number }> {
  if (!isShopRotationEnabled()) return { enabled: false, upserted: 0 };
  for (const offer of catalogue) {
    await prisma.shopOffer.upsert({
      where: { weekKey_itemId: { weekKey: offer.weekKey, itemId: offer.itemId } },
      create: { weekKey: offer.weekKey, kind: offer.kind, itemId: offer.itemId, priceXp: offer.priceXp, position: offer.position },
      update: { kind: offer.kind, priceXp: offer.priceXp, position: offer.position },
    });
  }
  return { enabled: true, upserted: catalogue.length };
}

async function offersOf(weekKey: string): Promise<ShopOfferView[]> {
  const rows = await prisma.shopOffer.findMany({ where: { weekKey }, orderBy: [{ position: "asc" }, { itemId: "asc" }] });
  return rows.map((row) => ({ id: row.id, weekKey: row.weekKey, kind: row.kind as ShopOfferKind, itemId: row.itemId, priceXp: row.priceXp, position: row.position }));
}

/** Boutique de la semaine courante et aperçu de la suivante. Éteint : `{ enabled: false }` sans aucune lecture. */
export async function getShopRotation(now: Date = new Date()): Promise<ShopRotation> {
  if (!isShopRotationEnabled()) return { enabled: false };
  const current = getShopWeek(now);
  const next = getNextShopWeek(now);
  const [currentOffers, nextOffers] = await Promise.all([offersOf(current.weekKey), offersOf(next.weekKey)]);
  return {
    enabled: true,
    current: { weekKey: current.weekKey, endsAt: current.endsAt, msRemaining: current.msRemaining, offers: currentOffers },
    next: { weekKey: next.weekKey, startsAt: next.startsAt, offers: nextOffers },
  };
}
