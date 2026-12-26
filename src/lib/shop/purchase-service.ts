import { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { lockCommunityProgress } from "@/lib/member-stats";
import { getProfileCosmetic, isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";
import { resolveOwnedIds } from "@/lib/profile-customization";
import { isTcgEnabled } from "@/lib/tcg/config";
import { trySyncAlbumRewards } from "@/lib/tcg/album-reward-service";
import { hasDrawableCard } from "@/lib/tcg/drawable-cards";
import { grantBoosterInTx, grantCardInTx, type GrantBoosterResult, type GrantCardResult } from "@/lib/tcg/shop-grant-service";
import { isShopLockTimeout, spendXpBalance } from "@/lib/xp-shop";
import { isShopRotationEnabled, weeklyPurchaseLimit } from "./config";
import { closedShelfForItem } from "./grade-shelves";
import { isShopCosmeticId } from "./rotation-catalogue";
import { isEligibleWeeklyCard } from "./rotation-draw";
import { SHOP_BOOSTER_ITEM_ID } from "./rotation-rules";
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
 * de `sourceId` unique par exemplaire (`shopOfferSourceId`).
 *
 * Limite par semaine : `weeklyPurchaseLimit` (3 boosters, 1 carte, 1 de chaque cosmétique). L'appelant transmet le nombre d'exemplaires
 * qu'il a AFFICHÉ (`alreadyPurchased`) : sous verrou, un autre nombre réel = double clic, rejeu ou page périmée, donc aucun achat. En
 * dernier recours, l'UNIQUE de `ShopPurchase` (premier exemplaire) et celui du `sourceId` au ledger (les suivants) refusent un doublon.
 *
 * BOOSTER et WEEKLY_CARD sont donnés par le TCG (`src/lib/tcg/shop-grant-service.ts`, contrat : docs/CARTES_OCTROI_BOUTIQUE.md) dans
 * cette même transaction, après le débit. Un octroi refusé LÈVE `ShopGrantRefused` : un simple `return` validerait le débit.
 */

export type PurchaseShopOfferStatus =
  | "purchased"
  | "already_owned"
  | "limit_reached"
  | "insufficient"
  | "grade_locked" // rayon fermé par le grade (V08)
  | "not_current"
  | "no_cards" // booster : aucune carte tirable, il ne pourrait pas s'ouvrir
  | "disabled"
  | "invalid"
  | "busy";

type ShopGrantRefusal = Exclude<GrantBoosterResult | GrantCardResult, { status: "granted" }>;

/** Traduction exhaustive des refus du TCG : un statut ajouté là-bas doit être traduit ici (vérifié par tsc). */
const GRANT_REFUSAL_STATUS: Record<ShopGrantRefusal["status"], PurchaseShopOfferStatus> = {
  tcg_disabled: "disabled",
  already_granted: "already_owned",
  not_active_member: "invalid",
  card_unknown: "invalid",
  card_inactive: "invalid",
  card_exclusive: "invalid",
  source_conflict: "invalid",
};

/** Octroi refusé après le débit : levée pour annuler toute la transaction, traduite hors d'elle. */
class ShopGrantRefused extends Error {
  constructor(readonly refusal: ShopGrantRefusal) {
    super(`Octroi refusé : ${refusal.status}`);
  }
}

const SHOP_TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };
const SHOP_LOCK_TIMEOUT_MS = 8_000;

/** Identifiant stable d'un exemplaire acheté, pour le débit comme pour l'octroi : `shop-offer:<semaine>:<article>`, puis `:2`, `:3` pour les suivants. */
export function shopOfferSourceId(weekKey: string, itemId: string, unit = 1): string {
  const base = `shop-offer:${weekKey}:${itemId}`;
  return unit === 1 ? base : `${base}:${unit}`;
}

/** `alreadyPurchased` : exemplaires de cet article déjà achetés cette semaine, tels que l'appelant les a affichés (`getWeeklyPurchases`). */
export async function purchaseShopOffer(userId: string, communityId: string, offerId: string, now: Date = new Date(), alreadyPurchased = 0): Promise<PurchaseShopOfferStatus> {
  if (!isShopRotationEnabled()) return "disabled";
  if (typeof offerId !== "string" || offerId.length === 0) return "invalid";

  const currentWeekKey = getShopWeek(now).weekKey;
  let cardGranted = false;
  try {
    const status = await prisma.$transaction(async (tx) => {
      // Même délai de verrou que la boutique XP : PostgreSQL annule l'attente (55P03) avant les 15 s de la transaction.
      await tx.$executeRaw`SELECT set_config('lock_timeout', ${String(SHOP_LOCK_TIMEOUT_MS)}, true)`;

      const offer = await tx.shopOffer.findUnique({ where: { id: offerId } });
      if (!offer) return "invalid" as const;
      if (offer.weekKey !== currentWeekKey) return "not_current" as const;
      const { kind, weekKey, itemId, priceXp } = offer;
      if (!Number.isInteger(priceXp) || priceXp <= 0) return "invalid" as const;
      // Mêmes interrupteurs que la lecture (`getShopRotation`) : ce qui y est masqué ne se vend pas.
      if (kind === "COSMETIC") {
        if (!isShopCosmeticId(itemId)) return "invalid" as const;
        if (getProfileCosmetic(itemId) && !isProfileCustomizationEnabled()) return "disabled" as const;
      } else if (kind === "WEEKLY_CARD" || (kind === "BOOSTER" && itemId === SHOP_BOOSTER_ITEM_ID)) {
        if (!isTcgEnabled()) return "disabled" as const;
      } else return "invalid" as const;

      if (!(await lockCommunityProgress(tx, communityId, userId))) return "invalid" as const;
      const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
      await scopedDb.communityMemberStats.createMany({ data: [{ communityId, userId }], skipDuplicates: true });
      await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;

      const previous = await scopedDb.shopPurchase.findFirst({ where: { communityId, userId, weekKey, itemId }, select: { quantity: true } });
      const purchased = previous?.quantity ?? 0;
      if (purchased !== alreadyPurchased) return "already_owned" as const;
      if (purchased >= weeklyPurchaseLimit(kind)) return "limit_reached" as const;

      if (kind === "COSMETIC") {
        const [cosmetics, entitlements] = await Promise.all([
          scopedDb.communityMemberCosmetic.findMany({ where: { communityId, userId }, select: { itemId: true } }),
          scopedDb.profileEntitlement.findMany({ where: { communityId, userId }, select: { key: true, source: true, startsAt: true, expiresAt: true, revokedAt: true } }),
        ]);
        // Possédé = acheté (boutique permanente ou rotation), gagné ou attribué : jamais de second paiement.
        const owned = resolveOwnedIds({ purchasedIds: cosmetics.map((row) => row.itemId), entitlements, now });
        if (owned.has(itemId) || cosmetics.some((row) => row.itemId === itemId)) return "already_owned" as const;
        const { xpLifetime } = await scopedDb.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } }, select: { xpLifetime: true } });
        if (closedShelfForItem(itemId, xpLifetime)) return "grade_locked" as const;
      }

      // Carte déjà possédée : l'achat reste possible, c'est un exemplaire de plus. `itemId` est `Card.id`, l'octroi attend `Card.code`.
      let cardCode: string | null = null;
      if (kind === "WEEKLY_CARD") {
        // FOR SHARE : la carte ne peut plus changer de rareté ni être retirée avant la fin de l'achat.
        await tx.$queryRaw`SELECT "id" FROM "Card" WHERE "id" = ${itemId} FOR SHARE`;
        const card = await tx.card.findUnique({ where: { id: itemId }, select: { code: true, rarity: true, active: true, metadata: true } });
        if (!card || !isEligibleWeeklyCard(card)) return "invalid" as const;
        cardCode = card.code;
      }

      if (kind === "BOOSTER" && !(await hasDrawableCard(tx))) return "no_cards" as const;

      const sourceId = shopOfferSourceId(weekKey, itemId, purchased + 1);
      const balance = await spendXpBalance(tx, communityId, userId, priceXp, sourceId);
      if (balance === null) return "insufficient" as const;

      // Débit fait : à partir d'ici, tout refus doit LEVER une erreur, jamais `return`.
      if (kind === "COSMETIC") {
        await scopedDb.communityMemberCosmetic.createMany({ data: [{ communityId, userId, itemId }], skipDuplicates: true });
      } else {
        const grant = cardCode === null
          ? await grantBoosterInTx(tx, { communityId, userId, sourceId, now })
          : await grantCardInTx(tx, { communityId, userId, sourceId, cardCode });
        if (grant.status !== "granted") throw new ShopGrantRefused(grant);
        cardGranted = cardCode !== null;
      }
      if (previous) {
        await scopedDb.shopPurchase.update({ where: { communityId_userId_weekKey_itemId: { communityId, userId, weekKey, itemId } }, data: { quantity: { increment: 1 } } });
      } else {
        await scopedDb.shopPurchase.create({ data: { communityId, userId, weekKey, offerId: offer.id, kind, itemId, priceXp } });
      }
      return "purchased" as const;
    }, SHOP_TX_OPTIONS);
    if (cardGranted) await trySyncAlbumRewards("shop-card", userId, communityId);
    return status;
  } catch (error) {
    if (error instanceof ShopGrantRefused) {
      const { refusal } = error;
      // Anomalie : cet achat a déjà donné une AUTRE carte. Rien n'est débité.
      if (refusal.status === "source_conflict") logger.error("shop-purchase", error, { userId, communityId, offerId, grantedCode: refusal.grantedCode });
      return GRANT_REFUSAL_STATUS[refusal.status];
    }
    if (isShopLockTimeout(error)) return "busy";
    // Filet : l'UNIQUE a refusé un second achat (la transaction est annulée en entier, rien n'est débité).
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "already_owned";
    throw error;
  }
}
