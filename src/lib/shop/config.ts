import type { CardRarity } from "@prisma/client";
import type { ShopOfferKind } from "./rotation-rules";

/**
 * Interrupteur de la boutique tournante (V03), ÉTEINT par défaut : `SHOP_ROTATION_ENABLED=true` (exactement) l'allume ;
 * vide ou absent = éteint. Allumage dans Vercel par ChatGPT ou Maxime, jamais par un agent. Helper UNIQUE des trois PR de la
 * boutique tournante (A catalogue et rotation, B achat et inventaire, C équipement) : ne pas créer d'autre variable.
 */
export function isShopRotationEnabled(): boolean {
  return process.env.SHOP_ROTATION_ENABLED === "true";
}

/**
 * RÉGLAGES DE LA SEMAINE AUTOMATIQUE (décisions de Maxime, décembre 2026) : le SEUL endroit à modifier. Un changement s'applique à la
 * prochaine semaine publiée, jamais à une semaine déjà publiée (docs/BOUTIQUE_ROTATION.md).
 * Le prix du booster (`BOOSTER_XP_PRICE`) et ceux des cosmétiques restent là où la boutique permanente les définit : un seul prix par article.
 */

/** Cosmétiques par semaine, de types différents. */
export const WEEKLY_COSMETIC_COUNT = 5;

/** Rareté EXACTE de la carte de la semaine (égalité stricte : une rareté supérieure ajoutée plus tard reste exclue). */
export const WEEKLY_CARD_RARITY = "LEGENDARY" satisfies CardRarity;

/** Prix de la carte de la semaine, en XP. */
export const WEEKLY_CARD_PRICE_XP = 1_500;

/** Boosters de la rotation par joueur et par semaine, en plus des achats quotidiens du booster permanent. Seul réglage appliqué TOUT DE SUITE, semaine en cours comprise. */
export const WEEKLY_BOOSTER_LIMIT = 3;

/** Exemplaires d'un même article par joueur et par semaine : la carte de la semaine et chaque cosmétique restent à 1. */
export function weeklyPurchaseLimit(kind: ShopOfferKind): number {
  return kind === "BOOSTER" ? WEEKLY_BOOSTER_LIMIT : 1;
}
