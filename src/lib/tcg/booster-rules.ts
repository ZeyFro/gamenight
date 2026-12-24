import type { CardRarity } from "@prisma/client";
import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";

/**
 * Règles pures du TCG (T04). VALEURS PROPOSÉES, À VALIDER PAR MAXIME : aucune n'est dans le cahier.
 */

/** Cartes par booster (proposé : 5). */
export const BOOSTER_SIZE = 5;

/** Aucune carte tirable (`hasDrawableCard`) : même phrase partout où un booster s'achète ou s'ouvre. */
export const CARDS_SOON = "Les cartes arrivent bientôt";

/** Prix d'un booster en XP, prélevé sur le SOLDE (`xpBalance`), jamais sur `xpLifetime` (proposé : 150, un cosmétique coûte 200 à 350). */
export const BOOSTER_XP_PRICE = 150;

/** Achats de boosters par membre et par jour civil Europe/Paris (proposé : 3, soit 450 XP au plus par jour). */
export const BOOSTER_DAILY_PURCHASE_CAP = 3;

/**
 * Raretés par ordre CROISSANT (même ordre que l'enum Prisma `CardRarity`, qui sert au tri de l'album). Sommet = cartes
 * holographiques perso de la team The Tower.
 */
export const RARITIES: readonly CardRarity[] = ["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC", "SUMMIT"];

/**
 * Poids de tirage PAR CARTE, en pour mille (décision du propriétaire) : Commune 69,7 % · Rare 22 % · Épique 6 % · Légendaire 2 % ·
 * Mythique 0,2 % · Sommet 0,1 %. Entiers (somme exacte = `BOOSTER_WEIGHT_TOTAL`, vérifiée par test) pour éviter les écarts de
 * virgule flottante. Chaque carte d'une même rareté reste équiprobable.
 */
export const BOOSTER_RARITY_WEIGHTS: Readonly<Record<CardRarity, number>> = {
  COMMON: 697,
  RARE: 220,
  EPIC: 60,
  LEGENDARY: 20,
  MYTHIC: 2,
  SUMMIT: 1,
};

/** Somme des poids : 1 000 pour mille = 100 %. */
export const BOOSTER_WEIGHT_TOTAL = 1000;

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

/** Raretés qui ont au moins une carte dans `pool`, par ordre croissant. */
export function availableRarities(pool: readonly DrawableCard[]): CardRarity[] {
  const present = new Set(pool.map((card) => card.rarity));
  return RARITIES.filter((rarity) => present.has(rarity));
}

/** Tire une rareté selon les poids du barème complet (`BOOSTER_RARITY_WEIGHTS`), SANS tenir compte du catalogue : le repli est `resolveRarity`. */
export function drawRarity(rng: Rng): CardRarity {
  let cursor = rng() * BOOSTER_WEIGHT_TOTAL;
  for (const rarity of RARITIES) {
    cursor -= BOOSTER_RARITY_WEIGHTS[rarity];
    if (cursor < 0) return rarity;
  }
  return RARITIES[RARITIES.length - 1];
}

/**
 * Repli quand la rareté tirée n'a aucune carte (active, non exclusive) : la rareté JUSTE EN DESSOUS, puis plus bas si elle est vide
 * aussi ; s'il n'y a plus rien en dessous, la plus proche rareté disponible AU-DESSUS. `null` si aucune rareté n'est disponible.
 * Remplace l'ancienne renormalisation des poids : le repli ne s'applique qu'une fois, après le tirage.
 */
export function resolveRarity(drawn: CardRarity, available: readonly CardRarity[]): CardRarity | null {
  if (available.length === 0) return null;
  const present = new Set(available);
  const index = RARITIES.indexOf(drawn);
  for (let i = index; i >= 0; i -= 1) if (present.has(RARITIES[i])) return RARITIES[i];
  for (let i = index + 1; i < RARITIES.length; i += 1) if (present.has(RARITIES[i])) return RARITIES[i];
  return null;
}

/** Indice uniforme dans [0, length). */
export function pickIndex(length: number, rng: Rng): number {
  return Math.min(length - 1, Math.floor(rng() * length));
}

/**
 * Tire `size` cartes (doublons possibles dans un booster) parmi `pool`. `[]` si le pool est vide : l'appelant refuse
 * alors l'ouverture AVANT de débiter. Déterministe pour un `rng` donné.
 */
export function drawBooster<C extends DrawableCard>(pool: readonly C[], rng: Rng, size: number = BOOSTER_SIZE): C[] {
  const available = availableRarities(pool);
  if (available.length === 0) return [];
  const byRarity = new Map<CardRarity, C[]>();
  for (const card of pool) byRarity.set(card.rarity, [...(byRarity.get(card.rarity) ?? []), card]);
  const drawn: C[] = [];
  for (let slot = 0; slot < size; slot += 1) {
    const rarity = resolveRarity(drawRarity(rng), available);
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
