import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { lockCommunityProgress } from "@/lib/member-stats";
import { getProfileCosmetic, isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";
import { resolveOwnedIds } from "@/lib/profile-customization";
import { isShopLockTimeout, spendXpBalance } from "@/lib/xp-shop";
import { isShopRotationEnabled } from "./config";
import { isShopCosmeticId } from "./rotation-catalogue";
import { getShopWeek } from "./rotation-week";

/**
 * Achat dans la boutique tournante (V03, PR B). BACKEND SEUL : aucune route, aucune action serveur, aucune UI.
 *
 * Le prix est TOUJOURS lu dans `ShopOffer.priceXp` (jamais fourni par l'appelant), et seule une offre de la semaine COURANTE
 * (Europe/Paris, `getShopWeek`) est achetable : l'aperçu de la semaine suivante ne l'est pas. Éteint (`SHOP_ROTATION_ENABLED`),
 * rien n'est lu ni écrit.
 *
 * Transaction calquée sur `buyShopItem` (`src/lib/xp-shop.ts`) : délai 15 s, `lock_timeout` 8 s (statut « busy », rien d'écrit),
 * `lockCommunityProgress` (communauté ACTIVE + membre ACTIF), puis `SELECT … FOR UPDATE` sur la ligne `CommunityMemberStats`.
 * Le débit passe par `spendXpBalance` : `xpBalance` SEUL (xpTotal et xpLifetime ne baissent jamais), ledger `SHOP_BALANCE_PURCHASE`
 * de `sourceId` unique `shop-offer:<weekKey>:<itemId>`. Double achat impossible : contrôle sous verrou, puis UNIQUE
 * (communityId, userId, weekKey, itemId) en dernier recours (un rejeu ou un appel concurrent ne débite jamais deux fois).
 *
 * FRONTIÈRE : BOOSTER et WEEKLY_CARD renvoient `unsupported`. Écrire un booster ou une carte exige `src/lib/tcg/*` (propriété du
 * chantier cartes) : `creditBoosterInTx` existe mais son registre n'a pas de source dédiée (`BoosterSource`), et réutiliser
 * `XP_PURCHASE` consommerait le plafond d'achats quotidien du booster permanent. À brancher par une petite PR côté cartes
 * (`grantBoosterInTx` avec sa propre source), voir docs/BOUTIQUE_ROTATION.md.
 */

export type PurchaseShopOfferStatus =
  | "purchased"
  | "already_owned"
  | "insufficient"
  | "not_current"
  | "disabled"
  | "invalid"
  | "busy"
  | "unsupported";

const SHOP_TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };
const SHOP_LOCK_TIMEOUT_MS = 8_000;

/** Identifiant stable de la ligne de ledger : un seul débit possible par (semaine, article), même rejoué. */
export function shopOfferSourceId(weekKey: string, itemId: string): string {
  return `shop-offer:${weekKey}:${itemId}`;
}

export async function purchaseShopOffer(userId: string, communityId: string, offerId: string, now: Date = new Date()): Promise<PurchaseShopOfferStatus> {
  if (!isShopRotationEnabled()) return "disabled";
  if (typeof offerId !== "string" || offerId.length === 0) return "invalid";

  const currentWeekKey = getShopWeek(now).weekKey;
  try {
    return await prisma.$transaction(async (tx) => {
      // Même délai de verrou que la boutique XP : PostgreSQL annule l'attente (55P03) avant les 15 s de la transaction.
      await tx.$executeRaw`SELECT set_config('lock_timeout', ${String(SHOP_LOCK_TIMEOUT_MS)}, true)`;

      const offer = await tx.shopOffer.findUnique({ where: { id: offerId } });
      if (!offer) return "invalid" as const;
      if (offer.weekKey !== currentWeekKey) return "not_current" as const;
      if (offer.kind === "BOOSTER" || offer.kind === "WEEKLY_CARD") return "unsupported" as const;
      if (offer.kind !== "COSMETIC" || !isShopCosmeticId(offer.itemId) || !Number.isInteger(offer.priceXp) || offer.priceXp <= 0) return "invalid" as const;
      // Même règle que la lecture (`getShopRotation`) et que la boutique permanente : un cosmétique de profil ne se vend pas tant que la personnalisation est éteinte.
      if (getProfileCosmetic(offer.itemId) && !isProfileCustomizationEnabled()) return "disabled" as const;

      if (!(await lockCommunityProgress(tx, communityId, userId))) return "invalid" as const;
      const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
      await scopedDb.communityMemberStats.createMany({ data: [{ communityId, userId }], skipDuplicates: true });
      await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;

      const [already, cosmetics, entitlements] = await Promise.all([
        scopedDb.shopPurchase.findFirst({ where: { communityId, userId, weekKey: offer.weekKey, itemId: offer.itemId }, select: { id: true } }),
        scopedDb.communityMemberCosmetic.findMany({ where: { communityId, userId }, select: { itemId: true } }),
        scopedDb.profileEntitlement.findMany({ where: { communityId, userId }, select: { key: true, source: true, startsAt: true, expiresAt: true, revokedAt: true } }),
      ]);
      // Possédé = acheté (boutique permanente ou rotation), gagné ou attribué : jamais de second paiement.
      const owned = resolveOwnedIds({ purchasedIds: cosmetics.map((row) => row.itemId), entitlements, now });
      if (already || owned.has(offer.itemId) || cosmetics.some((row) => row.itemId === offer.itemId)) return "already_owned" as const;

      const balance = await spendXpBalance(tx, communityId, userId, offer.priceXp, shopOfferSourceId(offer.weekKey, offer.itemId));
      if (balance === null) return "insufficient" as const;

      await scopedDb.shopPurchase.create({
        data: { communityId, userId, weekKey: offer.weekKey, offerId: offer.id, kind: offer.kind, itemId: offer.itemId, priceXp: offer.priceXp },
      });
      await scopedDb.communityMemberCosmetic.createMany({ data: [{ communityId, userId, itemId: offer.itemId }], skipDuplicates: true });
      return "purchased" as const;
    }, SHOP_TX_OPTIONS);
  } catch (error) {
    if (isShopLockTimeout(error)) return "busy";
    // Filet : l'UNIQUE a refusé un second achat (la transaction est annulée en entier, rien n'est débité).
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "already_owned";
    throw error;
  }
}
