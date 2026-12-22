import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";
import { PROFILE_COSMETICS } from "@/lib/profile-cosmetics";
import { isEntitlementActive, resolveOwnedIds } from "@/lib/profile-customization";
import { isShopRotationEnabled } from "./config";

/**
 * Inventaire des COSMÉTIQUES de la boutique (V03, PR B) : LECTURE SEULE, aucun nouveau drapeau, aucune écriture. Éteint
 * (`SHOP_ROTATION_ENABLED`), résultat vide et désactivé sans aucune lecture en base.
 *
 * Un booster ou une carte de la semaine achetés n'y figurent pas : ce ne sont pas des cosmétiques équipables. Leur possession est celle
 * du TCG (`BoosterBalance`, `CardInventory`).
 *
 * Sources (une seule par article, la plus précise gagne) :
 *  - `ROTATION_PURCHASE` : ligne `ShopPurchase` (achat dans la boutique tournante) ;
 *  - `SHOP_PURCHASE` : ligne `CommunityMemberCosmetic` sans achat de rotation (boutique XP permanente) ;
 *  - `EARNED` : droit actif `ProfileEntitlement` (gagné au grade ou aux étages, ou attribué) ;
 *  - `BOOSTER` : exclusif aux boosters du serveur, tant que le soutien est actif.
 */

export type ShopInventorySource = "SHOP_PURCHASE" | "ROTATION_PURCHASE" | "EARNED" | "BOOSTER";

export interface ShopInventoryItem {
  itemId: string;
  source: ShopInventorySource;
  kind: "COSMETIC";
  /** Date d'obtention ; `null` quand elle n'existe pas (exclusif booster : un état, pas un achat). */
  acquiredAt: Date | null;
}

export type ShopInventory = { enabled: false; items: [] } | { enabled: true; items: ShopInventoryItem[] };

/** Boost actif tenu par le cron (DISCORD_BOOSTERS_ENABLED exactement `true`), sans appel Discord : même lecture que la personnalisation du profil. */
async function readBoosterActive(userId: string, communityId: string): Promise<boolean> {
  if (process.env.DISCORD_BOOSTERS_ENABLED !== "true") return false;
  const { readStoredBoosterState } = await import("@/lib/booster-support");
  return (await readStoredBoosterState({ userId, communityId }))?.boosting === true;
}

export async function getShopInventory(userId: string, communityId: string, now: Date = new Date()): Promise<ShopInventory> {
  if (!isShopRotationEnabled()) return { enabled: false, items: [] };

  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const [rotation, cosmetics, entitlements, boosterActive] = await Promise.all([
    scopedDb.shopPurchase.findMany({ where: { communityId, userId, kind: "COSMETIC" }, select: { itemId: true, createdAt: true } }),
    scopedDb.communityMemberCosmetic.findMany({ where: { communityId, userId }, select: { itemId: true, purchasedAt: true } }),
    scopedDb.profileEntitlement.findMany({ where: { communityId, userId }, select: { key: true, source: true, startsAt: true, expiresAt: true, revokedAt: true } }),
    readBoosterActive(userId, communityId),
  ]);

  const items = new Map<string, ShopInventoryItem>();
  for (const row of rotation) {
    const previous = items.get(row.itemId);
    if (!previous || (previous.acquiredAt && row.createdAt < previous.acquiredAt)) items.set(row.itemId, { itemId: row.itemId, source: "ROTATION_PURCHASE", kind: "COSMETIC", acquiredAt: row.createdAt });
  }
  for (const row of cosmetics) {
    if (!items.has(row.itemId)) items.set(row.itemId, { itemId: row.itemId, source: "SHOP_PURCHASE", kind: "COSMETIC", acquiredAt: row.purchasedAt });
  }

  // Gagnés, attribués ou exclusifs : `resolveOwnedIds` est la règle unique de possession (un gagné ne s'obtient jamais par achat).
  const owned = resolveOwnedIds({ purchasedIds: cosmetics.map((row) => row.itemId), entitlements, now, boosterActive });
  for (const item of PROFILE_COSMETICS) {
    if (items.has(item.id) || !owned.has(item.id)) continue;
    if (item.acquisition.mode === "BOOSTER") {
      items.set(item.id, { itemId: item.id, source: "BOOSTER", kind: "COSMETIC", acquiredAt: null });
      continue;
    }
    const since = entitlements.filter((row) => row.key === item.id && row.source !== "BOOSTER" && isEntitlementActive(row, now)).map((row) => row.startsAt.getTime());
    items.set(item.id, { itemId: item.id, source: "EARNED", kind: "COSMETIC", acquiredAt: since.length > 0 ? new Date(Math.min(...since)) : null });
  }

  const sorted = [...items.values()].sort((a, b) => (b.acquiredAt?.getTime() ?? 0) - (a.acquiredAt?.getTime() ?? 0) || a.itemId.localeCompare(b.itemId));
  return { enabled: true, items: sorted };
}
