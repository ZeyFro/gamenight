import type { CardRarity } from "@prisma/client";
import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";

/**
 * Règles pures du TCG (T04). VALEURS PROPOSÉES, À VALIDER PAR MAXIME : aucune n'est dans le cahier.
 */

/** Cartes par booster (proposé : 5). */
export const BOOSTER_SIZE = 5;

/** Prix d'un booster en XP, prélevé sur le SOLDE (`xpBalance`), jamais sur `xpLifetime` (proposé : 150, un cosmétique coûte 200 à 350). */
export const BOOSTER_XP_PRICE = 150;

/** Achats de boosters par membre et par jour civil Europe/Paris (proposé : 3, soit 450 XP au plus par jour). */
export const BOOSTER_DAILY_PURCHASE_CAP = 3;

/** Probabilité de tirage par rareté, pour chaque carte d'un booster (proposé : 70 / 22 / 6 / 2). Mythique et Sommet n'y sont jamais. */
export const BOOSTER_RARITY_WEIGHTS: Readonly<Record<CardRarity, number>> = {
  COMMON: 70,
  RARE: 22,
  EPIC: 6,
  LEGENDARY: 2,
};

export const RARITIES: readonly CardRarity[] = ["COMMON", "RARE", "EPIC", "LEGENDARY"];

/** Générateur aléatoire injectable : renvoie un réel dans [0, 1). */
export type Rng = () => number;

export interface DrawableCard {
  id: string;
  code: string;
  name: string;
  rarity: CardRarity;
}

export type DrawnCard = DrawableCard;

/** Jour civil Europe/Paris (AAAA-MM-JJ), le même que `steamPlayDayKey` : jours de 23 h et 25 h inclus. */
export function boosterDayKey(date: Date): string {
  return getTowerParisDayKey(date);
}

/**
 * Retard maximal de saisie des résultats pour que la soirée compte comme « jour joué » (proposé : 7 jours). Au-delà, aucun
 * booster : sans borne, l'organisateur d'une soirée DONE ancienne pourrait saisir les résultats longtemps après et faire créditer
 * à chaque participant un jour joué que personne ne pouvait plus réclamer (pas de rattrapage, voir l'en-tête du service).
 */
export const DAILY_PLAY_MAX_LATE_DAYS = 7;

/** Nombre de jours civils Paris entre deux jours (clés AAAA-MM-JJ), `later` - `earlier`. */
function parisDaysBetween(earlier: Date, later: Date): number {
  const toDay = (date: Date) => {
    const [year, month, day] = boosterDayKey(date).split("-").map(Number);
    return Date.UTC(year, month - 1, day) / 86_400_000;
  };
  return toDay(later) - toDay(earlier);
}

/**
 * Instant qui désigne le « jour joué » d'une soirée : celui de sa DATE DE TENUE, pas celui de la saisie des résultats.
 * - soirée dans le futur : on ne dépasse pas aujourd'hui (`now`) ;
 * - soirée plus ancienne que `DAILY_PLAY_MAX_LATE_DAYS` jours civils Paris : `null`, pas de booster ;
 * - sinon la date de la soirée (jour civil Paris, une soirée à 23 h 30 reste du jour de sa tenue même si la saisie suit minuit).
 */
export function sessionPlayedInstant(heldAt: Date, now: Date): Date | null {
  if (heldAt.getTime() >= now.getTime()) return now;
  return parisDaysBetween(heldAt, now) > DAILY_PLAY_MAX_LATE_DAYS ? null : heldAt;
}

/**
 * Raretés réellement tirables : celles qui ont au moins une carte active. Les poids des autres sont ignorés (renormalisés),
 * pour qu'un catalogue encore incomplet (pas de légendaire livrée) ne bloque jamais l'ouverture.
 */
export function availableRarities(pool: readonly DrawableCard[]): CardRarity[] {
  const present = new Set(pool.map((card) => card.rarity));
  return RARITIES.filter((rarity) => present.has(rarity) && BOOSTER_RARITY_WEIGHTS[rarity] > 0);
}

/** Tire une rareté selon les poids restreints aux raretés disponibles. `null` si aucune. */
export function drawRarity(available: readonly CardRarity[], rng: Rng): CardRarity | null {
  if (available.length === 0) return null;
  const total = available.reduce((sum, rarity) => sum + BOOSTER_RARITY_WEIGHTS[rarity], 0);
  let cursor = rng() * total;
  for (const rarity of available) {
    cursor -= BOOSTER_RARITY_WEIGHTS[rarity];
    if (cursor < 0) return rarity;
  }
  return available[available.length - 1];
}

function pickIndex(length: number, rng: Rng): number {
  return Math.min(length - 1, Math.floor(rng() * length));
}

/**
 * Tire `size` cartes (doublons possibles dans un booster) parmi `pool`. `[]` si le pool est vide : l'appelant refuse
 * alors l'ouverture AVANT de débiter. Déterministe pour un `rng` donné.
 */
export function drawBooster(pool: readonly DrawableCard[], rng: Rng, size: number = BOOSTER_SIZE): DrawnCard[] {
  const available = availableRarities(pool);
  if (available.length === 0) return [];
  const byRarity = new Map<CardRarity, DrawableCard[]>();
  for (const card of pool) {
    if (!available.includes(card.rarity)) continue;
    byRarity.set(card.rarity, [...(byRarity.get(card.rarity) ?? []), card]);
  }
  const drawn: DrawnCard[] = [];
  for (let slot = 0; slot < size; slot += 1) {
    const rarity = drawRarity(available, rng);
    const cards = rarity ? byRarity.get(rarity) : undefined;
    if (!cards || cards.length === 0) continue;
    drawn.push(cards[pickIndex(cards.length, rng)]);
  }
  return drawn;
}

/** Agrège un tirage en quantités par carte (pour l'inventaire). */
export function tallyDraw(cards: readonly DrawnCard[]): Map<string, number> {
  const tally = new Map<string, number>();
  for (const card of cards) tally.set(card.id, (tally.get(card.id) ?? 0) + 1);
  return tally;
}
