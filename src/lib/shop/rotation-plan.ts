import { SHOP_COSMETIC_POOL, shopOfferPrice } from "./rotation-catalogue";
import { drawWeeklyCard, drawWeeklyCosmetics, isEligibleWeeklyCard, type WeeklyCardCandidate } from "./rotation-draw";
import { SHOP_BOOSTER_ITEM_ID, type ShopOfferInput } from "./rotation-rules";

/** Offre prête à publier : prix résolu depuis le code ; pour une carte, `itemId` est `Card.id` (le `code`, jusqu'à 80 caractères, ne tient pas dans la colonne). */
export type PlannedOffer = ShopOfferInput & { priceXp: number };

export interface ShopWeekPlan {
  offers: PlannedOffer[];
  /** `itemId` saisis à la main mais impossibles à vendre (carte non éligible, cosmétique inconnu) : non publiés, sans remplacement. */
  rejected: string[];
}

/**
 * Contenu d'une semaine, PUR (aucune I/O) : saisie manuelle si le catalogue en a une, sinon tirage automatique (cosmétiques, booster, carte).
 * Sert à la publication ET à l'aperçu : même entrée, même résultat.
 */
export function planShopWeek(input: {
  weekKey: string;
  catalogue: readonly ShopOfferInput[];
  cards: readonly WeeklyCardCandidate[];
  previousItemIds: ReadonlySet<string>;
}): ShopWeekPlan {
  const { weekKey, catalogue, cards, previousItemIds } = input;
  const manual = catalogue.filter((offer) => offer.weekKey === weekKey);
  const card = manual.length > 0 ? null : drawWeeklyCard(weekKey, cards, previousItemIds);
  const entries: Pick<ShopOfferInput, "kind" | "itemId" | "position">[] =
    manual.length > 0
      ? manual
      : [
          ...drawWeeklyCosmetics(weekKey, SHOP_COSMETIC_POOL, previousItemIds).map((item) => ({ kind: "COSMETIC" as const, itemId: item.id })),
          { kind: "BOOSTER" as const, itemId: SHOP_BOOSTER_ITEM_ID },
          ...(card ? [{ kind: "WEEKLY_CARD" as const, itemId: card.code }] : []),
        ].map((offer, position) => ({ ...offer, position }));

  const plan: ShopWeekPlan = { offers: [], rejected: [] };
  for (const { kind, itemId, position } of entries) {
    const storedId = kind === "WEEKLY_CARD" ? cards.find((row) => row.code === itemId && isEligibleWeeklyCard(row))?.id : itemId;
    const priceXp = shopOfferPrice(kind, itemId);
    if (storedId === undefined || priceXp === null) plan.rejected.push(itemId);
    else plan.offers.push({ weekKey, kind, itemId: storedId, priceXp, position });
  }
  plan.offers.sort((a, b) => a.position - b.position);
  return plan;
}
