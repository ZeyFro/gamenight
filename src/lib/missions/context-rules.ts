import type { CardRarity } from "@prisma/client";
import { CRAFT_FRAGMENT_COST, RECYCLE_FRAGMENTS, isExclusiveCard, spareCopies } from "@/lib/tcg/duplicate-rules";

/**
 * Barèmes lus comme PARTIELS : une rareté sans barème (Mythique, Sommet) n'est ni recyclable ni fabricable. Le cast compile
 * aussi bien quand les tables sont `Record<CardRarity, number>` que `Partial<Record<CardRarity, number>>`.
 */
const recycleGainOf = (rarity: CardRarity): number | undefined => (RECYCLE_FRAGMENTS as Readonly<Partial<Record<CardRarity, number>>>)[rarity];
const craftCostOf = (rarity: CardRarity): number | undefined => (CRAFT_FRAGMENT_COST as Readonly<Partial<Record<CardRarity, number>>>)[rarity];

/**
 * Faits PURS de l'état TCG d'un joueur pour l'éligibilité des missions (R08) : aucune I/O. `missionContext`
 * (mission-service.ts) les alimente avec des requêtes groupées ; le catalogue ne voit que `MissionContext`.
 */

export interface OwnedCardRow {
  rarity: CardRarity;
  quantity: number;
  metadata: unknown;
}

export interface CatalogCardRow {
  rarity: CardRarity;
  metadata: unknown;
}

export interface TcgFacts {
  /** Exemplaires en trop recyclables (la dernière copie de chaque carte est gardée). */
  recyclableCopies: number;
  /** Au moins une carte active et non exclusive est fabricable avec les fragments possédés. */
  canCraft: boolean;
  /** Au moins un doublon échangeable (non exclusif) : à combiner avec « a un ami » côté appelant. */
  hasTradableSpare: boolean;
}

export function deriveTcgFacts(
  owned: readonly OwnedCardRow[],
  fragments: Readonly<Partial<Record<CardRarity, number>>>,
  activeCards: readonly CatalogCardRow[],
): TcgFacts {
  let recyclableCopies = 0;
  let hasTradableSpare = false;
  for (const row of owned) {
    const spare = spareCopies(row.quantity);
    if (spare < 1) continue;
    if (recycleGainOf(row.rarity) !== undefined) recyclableCopies += spare;
    if (!isExclusiveCard(row.metadata)) hasTradableSpare = true;
  }
  const canCraft = activeCards.some((card) => {
    const cost = craftCostOf(card.rarity);
    return cost !== undefined && !isExclusiveCard(card.metadata) && (fragments[card.rarity] ?? 0) >= cost;
  });
  return { recyclableCopies, canCraft, hasTradableSpare };
}
