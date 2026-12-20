import { isTowerOwner } from "./tower-config";

// E02 : étages permanents crédités par communauté. Seul High Ranker dépend de la saison.
export const TOWER_RANKER_FLOORS = 15;
export const TOWER_HIGH_RANKER_FLOORS = 50;
export const TOWER_HIGH_RANKER_SEASON_CHALLENGES = 5;
export const TOWER_STEPS = [
  { rank: "Régulier", floors: 0, challenges: 0 },
  { rank: "Ranker", floors: TOWER_RANKER_FLOORS, challenges: 0 },
  { rank: "High Ranker", floors: TOWER_HIGH_RANKER_FLOORS, challenges: TOWER_HIGH_RANKER_SEASON_CHALLENGES },
  { rank: "Irrégulier", floors: 100, challenges: 0 },
  { rank: "Examinateur", floors: 175, challenges: 0 },
  { rank: "Gardien", floors: 275, challenges: 0 },
  { rank: "Grande Famille", floors: 400, challenges: 0 },
] as const;
type EarnedRank = typeof TOWER_STEPS[number]["rank"];
const king = "King of the Tower";
export type TowerPersonalRank = EarnedRank | typeof king;
export type TowerRankOptions = { discordId?: string | null };
export type TowerRankStep = { rank: EarnedRank; floorsMissing: string; challengesMissing: number };

export function getTowerPersonalRank(floor: number | bigint, seasonChallenges: number, options: TowerRankOptions = {}): TowerPersonalRank {
  if (floor < 0 || (typeof floor === "number" && !Number.isSafeInteger(floor))) throw new RangeError("Étage invalide");
  if (!Number.isSafeInteger(seasonChallenges) || seasonChallenges < 0) throw new RangeError("Défis validés invalides");
  if (isTowerOwner(options.discordId)) return king;
  let rank: EarnedRank = "Régulier";
  for (const step of TOWER_STEPS) {
    if (floor >= step.floors && seasonChallenges >= step.challenges) rank = step.rank;
  }
  return rank;
}

export function nextTowerRankStep(floor: number | bigint, seasonChallenges: number, options: TowerRankOptions = {}): TowerRankStep | null {
  const rank = getTowerPersonalRank(floor, seasonChallenges, options);
  if (rank === king) return null;
  const next = TOWER_STEPS[TOWER_STEPS.findIndex(step => step.rank === rank) + 1];
  if (!next) return null;
  return {
    rank: next.rank,
    floorsMissing: floor >= next.floors ? "0" : String(BigInt(next.floors) - BigInt(floor)),
    challengesMissing: Math.max(0, next.challenges - seasonChallenges),
  };
}

export function towerRankLabel(rank: TowerPersonalRank): string {
  return rank;
}

const order: TowerPersonalRank[] = [...TOWER_STEPS.map(step => step.rank), king];
export function compareTowerRanks(a: TowerPersonalRank, b: TowerPersonalRank): number {
  if (!order.includes(a) || !order.includes(b)) throw new RangeError("Rang inconnu");
  return order.indexOf(a) - order.indexOf(b);
}

export const TOWER_RANK_PRESENTATION = {
  "Régulier": { colorName: "gris", hex: "#6b7280" },
  "Ranker": { colorName: "or", hex: "#f59e0b" },
  "High Ranker": { colorName: "rouge", hex: "#dc2626" },
  "Irrégulier": { colorName: "violet", hex: "#8b5cf6" },
  "Examinateur": { colorName: "bleu", hex: "#3b82f6" },
  "Gardien": { colorName: "vert", hex: "#10b981" },
  "Grande Famille": { colorName: "rose", hex: "#ec4899" },
  [king]: { colorName: "ambre", hex: "#facc15" },
} as const satisfies Record<TowerPersonalRank, { colorName: string; hex: string }>;
