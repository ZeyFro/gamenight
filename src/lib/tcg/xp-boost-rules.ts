import type { CardRarity } from "@prisma/client";
import { RARITIES_WITHOUT_XP_BOOST, XP_BOOST_BY_RARITY, XP_BOOST_MAX_PERCENT, type XpBoostRarity } from "@/lib/tcg/config";

/** Règles PURES du boost d'XP par carte (T06 PR 3). Paramètres : `src/lib/tcg/config.ts`. */

export const XP_BOOST_REFUSAL = "Cette rareté ne peut pas encore être utilisée pour un boost d'XP.";

export function hasXpBoost(rarity: CardRarity): rarity is XpBoostRarity {
  return !(RARITIES_WITHOUT_XP_BOOST as readonly CardRarity[]).includes(rarity);
}

export function xpBoostFor(rarity: XpBoostRarity): { percent: number; durationMs: number } {
  return XP_BOOST_BY_RARITY[rarity];
}

/**
 * Pourcentage réellement appliqué : le PLUS GRAND de C089 (Nitro, `boosterPercent`, 0 si non booster) et du boost de carte,
 * jamais la somme ni le produit, plafonné à `XP_BOOST_MAX_PERCENT`.
 */
export function effectiveXpPercent(boosterPercent: number, cardPercent: number): number {
  return Math.min(XP_BOOST_MAX_PERCENT, Math.max(0, boosterPercent, cardPercent));
}

/** Même arrondi que C089 (`applyBoosterXpBonus`) : à l'entier le plus proche, demi vers le haut. Montant nul ou négatif inchangé. */
export function applyXpPercent(amount: number, percent: number): number {
  if (!Number.isInteger(amount) || amount <= 0 || percent <= 0) return amount;
  return amount + Math.floor((amount * percent + 50) / 100);
}

/**
 * Motifs d'XP que le boost de carte ne touche jamais : le remboursement d'une mise (le bonus créerait de l'XP à partir de rien) et les paliers du
 * pass de saison (montant fixe : on ne garde pas ses paliers pour les récupérer pendant un boost).
 */
export function cardBoostAppliesTo(reason: string): boolean {
  return reason !== "XP_BET_WON" && reason !== "SEASON_PASS";
}
