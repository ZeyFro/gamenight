/** Jauge de recyclage : où en sont les fragments d'une rareté avant la prochaine fabrication. Pur, utilisable côté client. */
export interface CraftProgress {
  /** Fabrications déjà payables. */
  ready: number;
  /** Fragments déjà mis vers la suivante, de 0 à `cost - 1`. */
  toward: number;
  cost: number;
  percent: number;
}

export function craftProgress(fragments: number, cost: number): CraftProgress {
  const toward = fragments % cost;
  return { ready: Math.floor(fragments / cost), toward, cost, percent: Math.floor((toward * 100) / cost) };
}
