import type { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { getProfileCosmetic, isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";
import { isTcgEnabled } from "@/lib/tcg/config";
import { isShopRotationEnabled, WEEKLY_CARD_RARITY } from "./config";
import { isShopCosmeticId, SHOP_ROTATION_CATALOGUE } from "./rotation-catalogue";
import { isEligibleWeeklyCard } from "./rotation-draw";
import { planShopWeek, type PlannedOffer } from "./rotation-plan";
import type { ShopOfferInput, ShopOfferKind } from "./rotation-rules";
import { getNextShopWeek, getPreviousShopWeek, getShopWeek } from "./rotation-week";
import { isReadOnlyMode } from "@/lib/read-only";

/**
 * Boutique tournante (V03) : lecture, et publication PARESSEUSE de la semaine courante. AUCUNE route, AUCUN cron : la première lecture de
 * la semaine écrit ses offres. Une semaine qui a au moins une ligne `ShopOffer` est publiée et FIGÉE : plus jamais d'ajout, de modification
 * ni de suppression. L'aperçu de la semaine suivante est calculé, jamais écrit. Éteint (`SHOP_ROTATION_ENABLED`), rien n'est lu ni écrit.
 */

/** Offre de l'aperçu : pas encore publiée, donc sans identifiant achetable. */
export type ShopOfferPreview = PlannedOffer;

export interface ShopOfferView extends ShopOfferPreview {
  /** Identifiant de la ligne `ShopOffer` : c'est lui que `purchaseShopOffer` attend. */
  id: string;
}

export type ShopRotation =
  | { enabled: false }
  | {
      enabled: true;
      current: { weekKey: string; endsAt: Date; msRemaining: number; offers: ShopOfferView[] };
      next: { weekKey: string; startsAt: Date; offers: ShopOfferPreview[] };
    };

const PUBLISH_TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

type Db = Prisma.TransactionClient;

async function publishedOffers(db: Db, weekKey: string): Promise<ShopOfferView[]> {
  const rows = await db.shopOffer.findMany({ where: { weekKey }, orderBy: [{ position: "asc" }, { itemId: "asc" }] });
  return rows.map((row) => ({ id: row.id, weekKey: row.weekKey, kind: row.kind as ShopOfferKind, itemId: row.itemId, priceXp: row.priceXp, position: row.position }));
}

/** Cartes candidates ; `planShopWeek` applique la règle complète (`isEligibleWeeklyCard`). */
function weeklyCardCandidates(db: Db) {
  return db.card.findMany({ where: { rarity: WEEKLY_CARD_RARITY, active: true }, select: { id: true, code: true, rarity: true, active: true, metadata: true } });
}

const itemIdsOf = (offers: readonly { itemId: string }[]) => new Set(offers.map((offer) => offer.itemId));

/** Offres figées de la semaine courante ; les publie si elle n'en a aucune. */
async function ensureCurrentWeek(now: Date, catalogue: readonly ShopOfferInput[]): Promise<ShopOfferView[]> {
  const { weekKey } = getShopWeek(now);
  const existing = await publishedOffers(prisma, weekKey);
  if (existing.length > 0 || isReadOnlyMode()) return existing;

  return prisma.$transaction(async (tx) => {
    // Une seule publication par semaine : les lectures simultanées attendent ici, puis trouvent les lignes déjà validées.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`shop-rotation:${weekKey}`}, 0))`;
    const published = await publishedOffers(tx, weekKey);
    if (published.length > 0) return published;

    const cards = await weeklyCardCandidates(tx);
    const previousKey = getPreviousShopWeek(now).weekKey;
    const previousRows = await publishedOffers(tx, previousKey);
    // Semaine précédente jamais lue, donc jamais publiée : sa saisie manuelle, ou son tirage sans exclusion (on ne remonte pas plus loin).
    const previous = previousRows.length > 0 ? previousRows : planShopWeek({ weekKey: previousKey, catalogue, cards, previousItemIds: new Set() }).offers;

    const plan = planShopWeek({ weekKey, catalogue, cards, previousItemIds: itemIdsOf(previous) });
    if (plan.rejected.length > 0) logger.warn("shop-rotation", "Offres saisies à la main non publiées (carte non éligible ou article inconnu)", { weekKey, itemIds: plan.rejected });
    await tx.shopOffer.createMany({ data: plan.offers });
    return publishedOffers(tx, weekKey);
  }, PUBLISH_TX_OPTIONS);
}

/** Masque, sans toucher aux lignes figées, ce qui n'est pas vendable à cet instant (interrupteurs éteints, cosmétique retiré de la vente, carte qui n'est plus éligible). */
async function sellableNow(cardIds: string[]): Promise<(offer: ShopOfferPreview) => boolean> {
  const tcg = isTcgEnabled();
  const profile = isProfileCustomizationEnabled();
  const cards = tcg && cardIds.length > 0 ? await prisma.card.findMany({ where: { id: { in: cardIds } }, select: { id: true, rarity: true, active: true, metadata: true } }) : [];
  const sellableCards = new Set(cards.filter(isEligibleWeeklyCard).map((card) => card.id));
  return (offer) => {
    if (offer.kind === "BOOSTER") return tcg;
    if (offer.kind === "WEEKLY_CARD") return sellableCards.has(offer.itemId);
    return isShopCosmeticId(offer.itemId) && (profile || !getProfileCosmetic(offer.itemId));
  };
}

/** Offres de la semaine courante SI elle est déjà publiée et vendable, pour l'annonce de l'accueil. Ne publie jamais rien ; éteint, ne lit rien. */
export async function readPublishedWeekOffers(now: Date): Promise<ShopOfferView[]> {
  if (!isShopRotationEnabled()) return [];
  const offers = await publishedOffers(prisma, getShopWeek(now).weekKey);
  const isSellable = await sellableNow(offers.filter((offer) => offer.kind === "WEEKLY_CARD").map((offer) => offer.itemId));
  return offers.filter(isSellable);
}

/** Boutique de la semaine courante (publiée au besoin) et aperçu calculé de la suivante. Éteint : `{ enabled: false }` sans aucune lecture. */
export async function getShopRotation(now: Date = new Date(), catalogue: readonly ShopOfferInput[] = SHOP_ROTATION_CATALOGUE): Promise<ShopRotation> {
  if (!isShopRotationEnabled()) return { enabled: false };
  const current = getShopWeek(now);
  const next = getNextShopWeek(now);
  const currentOffers = await ensureCurrentWeek(now, catalogue);
  const nextOffers = planShopWeek({ weekKey: next.weekKey, catalogue, cards: await weeklyCardCandidates(prisma), previousItemIds: itemIdsOf(currentOffers) }).offers;
  const isSellable = await sellableNow([...currentOffers, ...nextOffers].filter((offer) => offer.kind === "WEEKLY_CARD").map((offer) => offer.itemId));
  return {
    enabled: true,
    current: { weekKey: current.weekKey, endsAt: current.endsAt, msRemaining: current.msRemaining, offers: currentOffers.filter(isSellable) },
    next: { weekKey: next.weekKey, startsAt: next.startsAt, offers: nextOffers.filter(isSellable) },
  };
}
