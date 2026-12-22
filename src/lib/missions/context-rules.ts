import type { CardRarity } from "@prisma/client";
import { RECYCLE_FRAGMENTS, craftBlocker, isCraftableRarity, isExclusiveCard, spareCopies } from "@/lib/tcg/duplicate-rules";

/**
 * Barème lu comme PARTIEL : une rareté sans barème (Mythique, Sommet) n'est pas recyclable. Le cast compile aussi bien quand la
 * table est `Record<CardRarity, number>` que `Partial<Record<CardRarity, number>>`.
 */
const recycleGainOf = (rarity: CardRarity): number | undefined => (RECYCLE_FRAGMENTS as Readonly<Partial<Record<CardRarity, number>>>)[rarity];

/**
 * Faits PURS de l'état TCG d'un joueur pour l'éligibilité des missions (R08) : aucune I/O. `missionContext`
 * (mission-service.ts) les alimente avec des requêtes groupées ; le catalogue ne voit que `MissionContext`.
 */

export interface OwnedCardRow {
  rarity: CardRarity;
  quantity: number;
  metadata: unknown;
}

/** Cartes actives NON exclusives qui manquent au joueur, comptées par `countCatalogue` (une ligne par jeu et par rareté). */
export interface MissingCardsRow {
  rarity: CardRarity;
  missingRegular: number;
}

export interface TcgFacts {
  /** Exemplaires en trop recyclables (la dernière copie de chaque carte est gardée). */
  recyclableCopies: number;
  /** Dans au moins un jeu, une carte fabricable manque dans une rareté dont le joueur a le coût en fragments (même règle que `craftMissingCard`). */
  canCraft: boolean;
  /** Au moins un doublon échangeable (non exclusif) : à combiner avec « a un ami » côté appelant. */
  hasTradableSpare: boolean;
}

export function deriveTcgFacts(
  owned: readonly OwnedCardRow[],
  fragments: Readonly<Partial<Record<CardRarity, number>>>,
  missingCards: readonly MissingCardsRow[],
): TcgFacts {
  let recyclableCopies = 0;
  let hasTradableSpare = false;
  for (const row of owned) {
    const spare = spareCopies(row.quantity);
    if (spare < 1) continue;
    if (recycleGainOf(row.rarity) !== undefined) recyclableCopies += spare;
    if (!isExclusiveCard(row.metadata)) hasTradableSpare = true;
  }
  const canCraft = missingCards.some(({ rarity, missingRegular }) =>
    isCraftableRarity(rarity) && craftBlocker({ rarity, missing: missingRegular, missingExclusive: 0, fragments: fragments[rarity] ?? 0 }) === null);
  return { recyclableCopies, canCraft, hasTradableSpare };
}
