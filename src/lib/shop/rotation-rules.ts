import { SHOP_WEEK_KEY_PATTERN } from "./rotation-week";

/**
 * Règles PURES du catalogue de la boutique tournante (V03) : type d'une offre et validateur. Aucune I/O.
 * Le cahier interdit toute vente de carte à l'unité, sauf UNE « carte de la semaine » en vitrine.
 */

export const SHOP_OFFER_KINDS = ["COSMETIC", "BOOSTER", "WEEKLY_CARD"] as const;
export type ShopOfferKind = (typeof SHOP_OFFER_KINDS)[number];

/** Identifiant fixe de l'offre « booster » (le seul produit booster vendu). */
export const SHOP_BOOSTER_ITEM_ID = "tcg-booster";

/** Offre saisie à la main dans `SHOP_ROTATION_CATALOGUE`. */
export interface ShopOfferInput {
  weekKey: string;
  kind: ShopOfferKind;
  /** Cosmétique : son id. Booster : `SHOP_BOOSTER_ITEM_ID`. Carte de la semaine : le `code` de la carte. Le prix ne se saisit pas : `shopOfferPrice`. */
  itemId: string;
  /** Ordre d'affichage dans la semaine (entier ≥ 0). */
  position: number;
}

export interface ShopCatalogueContext {
  /** Vrai si `itemId` est un cosmétique achetable en boutique (mode SHOP du catalogue de profil, ou boutique XP historique). */
  isShopCosmetic: (itemId: string) => boolean;
}

const MAX_ITEM_ID_LENGTH = 64;
/** Longueur de `Card.code`. */
const MAX_CARD_CODE_LENGTH = 80;

/** Renvoie la liste des erreurs en français (vide = catalogue valide). Ne lève jamais. */
export function validateShopCatalogue(offers: readonly ShopOfferInput[], ctx: ShopCatalogueContext): string[] {
  const errors: string[] = [];
  const itemsByWeek = new Map<string, Set<string>>();
  const positionsByWeek = new Map<string, Set<number>>();
  const weeklyCards = new Map<string, number>();

  offers.forEach((offer, index) => {
    const at = `offre #${index + 1} (${offer.weekKey} / ${offer.itemId})`;
    if (typeof offer.weekKey !== "string" || !SHOP_WEEK_KEY_PATTERN.test(offer.weekKey)) errors.push(`${at} : clé de semaine mal formée (attendu AAAA-Www).`);
    if (!SHOP_OFFER_KINDS.includes(offer.kind)) errors.push(`${at} : type d'offre inconnu.`);
    const maxLength = offer.kind === "WEEKLY_CARD" ? MAX_CARD_CODE_LENGTH : MAX_ITEM_ID_LENGTH;
    if (typeof offer.itemId !== "string" || offer.itemId.length === 0 || offer.itemId.length > maxLength) errors.push(`${at} : itemId vide ou trop long (max ${maxLength}).`);
    if (!Number.isInteger(offer.position) || offer.position < 0) errors.push(`${at} : la position doit être un entier ≥ 0.`);

    if (offer.kind === "COSMETIC" && !ctx.isShopCosmetic(offer.itemId)) errors.push(`${at} : cosmétique inconnu ou non vendable en boutique.`);
    if (offer.kind === "BOOSTER" && offer.itemId !== SHOP_BOOSTER_ITEM_ID) errors.push(`${at} : un booster a pour itemId « ${SHOP_BOOSTER_ITEM_ID} ».`);
    if (offer.kind === "WEEKLY_CARD") weeklyCards.set(offer.weekKey, (weeklyCards.get(offer.weekKey) ?? 0) + 1);

    const items = itemsByWeek.get(offer.weekKey) ?? new Set<string>();
    if (items.has(offer.itemId)) errors.push(`${at} : itemId en double dans la semaine.`);
    items.add(offer.itemId);
    itemsByWeek.set(offer.weekKey, items);

    const positions = positionsByWeek.get(offer.weekKey) ?? new Set<number>();
    if (positions.has(offer.position)) errors.push(`${at} : position ${offer.position} en double dans la semaine.`);
    positions.add(offer.position);
    positionsByWeek.set(offer.weekKey, positions);
  });

  for (const [weekKey, count] of weeklyCards) {
    if (count > 1) errors.push(`${weekKey} : une seule « carte de la semaine » par semaine (${count} trouvées) ; aucune autre vente de carte à l'unité.`);
  }
  return errors;
}
