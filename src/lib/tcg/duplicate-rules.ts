import type { CardRarity } from "@prisma/client";

/**
 * Règles pures des doublons du TCG (T05). Barèmes du cahier (T05) ; le reste est PROPOSÉ, À VALIDER PAR MAXIME.
 * Mythique et Sommet n'existent pas dans `CardRarity` : ils ne sont donc ni recyclables ni fabricables par construction.
 */

/** Fragments gagnés en recyclant UN doublon, par rareté (cahier T05 : 1 / 5 / 20 / 100). */
export const RECYCLE_FRAGMENTS: Readonly<Record<CardRarity, number>> = {
  COMMON: 1,
  RARE: 5,
  EPIC: 20,
  LEGENDARY: 100,
};

/** Fabriquer une carte précise coûte 10 fois le gain de recyclage (cahier T05 : 10 / 50 / 200 / 1 000). */
export const CRAFT_COST_MULTIPLIER = 10;

export const CRAFT_FRAGMENT_COST: Readonly<Record<CardRarity, number>> = {
  COMMON: RECYCLE_FRAGMENTS.COMMON * CRAFT_COST_MULTIPLIER,
  RARE: RECYCLE_FRAGMENTS.RARE * CRAFT_COST_MULTIPLIER,
  EPIC: RECYCLE_FRAGMENTS.EPIC * CRAFT_COST_MULTIPLIER,
  LEGENDARY: RECYCLE_FRAGMENTS.LEGENDARY * CRAFT_COST_MULTIPLIER,
};

/** Échanges par joueur et par fenêtre de 24 h (cahier T05 : 3). Les deux parties sont comptées. */
export const TRADE_DAILY_CAP = 3;
export const TRADE_WINDOW_MS = 24 * 3600 * 1000;

/** Exemplaires qu'on garde toujours : on ne recycle ni n'échange jamais la dernière copie. */
export const KEPT_COPIES = 1;

/** Exemplaires disponibles (doublons) pour une quantité possédée. */
export function spareCopies(quantity: number): number {
  return Math.max(0, quantity - KEPT_COPIES);
}

/**
 * Carte exclusive (liée aux exploits et aux étages de la Tour, cahier T04) : `metadata.exclusive === true`.
 * CONVENTION PROPOSÉE : le schéma n'a pas de colonne dédiée et le cahier ne dit pas comment on les marque.
 * Une carte exclusive n'est ni fabricable ni échangeable (recyclable, c'est un doublon comme un autre).
 */
export function isExclusiveCard(metadata: unknown): boolean {
  return typeof metadata === "object" && metadata !== null && !Array.isArray(metadata) && (metadata as Record<string, unknown>).exclusive === true;
}

export function recycleGain(rarity: CardRarity, count: number): number {
  return RECYCLE_FRAGMENTS[rarity] * count;
}

/** Début de la fenêtre fixe de 24 h (alignée sur le jour UTC, comme les autres plafonds partagés) contenant `nowMs`. */
export function tradeWindowStart(nowMs: number): Date {
  return new Date(Math.floor(nowMs / TRADE_WINDOW_MS) * TRADE_WINDOW_MS);
}
