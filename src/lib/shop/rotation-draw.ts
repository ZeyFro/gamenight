import { createHash } from "node:crypto";
import { isExclusiveCard } from "@/lib/tcg/duplicate-rules";
import { WEEKLY_CARD_RARITY, WEEKLY_COSMETIC_COUNT } from "./config";

/**
 * Tirage PUR de la semaine automatique (V03) : aucune I/O, aucun hasard. Chaque article reçoit une empreinte SHA-256 de
 * `weekKey:id` et l'ordre des empreintes fait le tirage : même semaine et même réserve = même résultat, quel que soit l'ordre des tableaux.
 */

export interface DrawableCosmetic {
  id: string;
  kind: string;
}

export interface WeeklyCardCandidate {
  id: string;
  code: string;
  /** Texte et non `CardRarity` : la règle reste vraie pour les raretés ajoutées plus tard à l'enum (Mythique, Sommet). */
  rarity: string;
  active: boolean;
  metadata: unknown;
}

function rankForWeek<T>(weekKey: string, items: readonly T[], idOf: (item: T) => string): T[] {
  return items
    .map((item) => ({ item, id: idOf(item), hash: createHash("sha256").update(`${weekKey}:${idOf(item)}`).digest("hex") }))
    .sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : a.id < b.id ? -1 : 1))
    .map((entry) => entry.item);
}

/**
 * Cosmétiques de la semaine : types distincts, sans reprendre ceux de la semaine précédente. Si la réserve ne suffit pas, on
 * accepte d'abord une reprise, puis deux articles du même type ; à défaut, on rend ce qui existe.
 */
export function drawWeeklyCosmetics<T extends DrawableCosmetic>(
  weekKey: string,
  pool: readonly T[],
  previousItemIds: ReadonlySet<string>,
  count: number = WEEKLY_COSMETIC_COUNT,
): T[] {
  const ranked = rankForWeek(weekKey, pool, (item) => item.id);
  // Les reprises passent toujours après les articles nouveaux.
  const ordered = [...ranked.filter((item) => !previousItemIds.has(item.id)), ...ranked.filter((item) => previousItemIds.has(item.id))];
  const drawn: T[] = [];
  const kinds = new Set<string>();
  for (const item of ordered) {
    if (drawn.length >= count) break;
    if (kinds.has(item.kind)) continue;
    kinds.add(item.kind);
    drawn.push(item);
  }
  for (const item of ordered) {
    if (drawn.length >= count) break;
    if (!drawn.includes(item)) drawn.push(item);
  }
  return drawn;
}

/** Carte vendable comme carte de la semaine : rareté EXACTE du réglage, active, non exclusive. */
export function isEligibleWeeklyCard(card: Pick<WeeklyCardCandidate, "rarity" | "active" | "metadata">): boolean {
  return card.rarity === WEEKLY_CARD_RARITY && card.active && !isExclusiveCard(card.metadata);
}

/** Carte de la semaine, différente de la précédente s'il y en a une autre ; `null` si aucune n'est éligible. Empreinte sur `code`, stable d'une base à l'autre. */
export function drawWeeklyCard<T extends WeeklyCardCandidate>(weekKey: string, cards: readonly T[], previousItemIds: ReadonlySet<string>): T | null {
  const ranked = rankForWeek(weekKey, cards.filter(isEligibleWeeklyCard), (card) => card.code);
  return ranked.find((card) => !previousItemIds.has(card.id)) ?? ranked[0] ?? null;
}
