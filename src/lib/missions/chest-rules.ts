import type { MissionState } from "./rules";
import { allMissionsCompleted } from "./rules";

/**
 * Règles PURES du coffre de complétion QUOTIDIEN (R08, PR 3/4) : aucune I/O, aucune lecture d'environnement.
 *
 * - Ouvrable quand TOUTES les missions du jour existantes sont terminées, et qu'il y en a AU MOINS une. Avec moins de 3 missions
 *   éligibles (joueur sans Steam partagé ni TCG), le coffre s'ouvre quand toutes celles qui existent sont faites (décision produit).
 * - Une seule ouverture par jour civil Paris. Un coffre non ouvert n'expire pas de façon punitive : il reste ouvrable tant que le
 *   jour n'est pas passé, puis il est simplement perdu, sans aucune conséquence (ni série, ni pénalité, ni trace).
 * - Le coffre HEBDOMADAIRE (par paliers) est plus bas dans ce fichier : il a ses propres règles et ses propres clés de registre.
 */

export type ChestState = "LOCKED" | "CLAIMABLE" | "CLAIMED";

export interface ChestInput {
  missions: readonly { status: MissionState }[];
  /** Une ligne du registre existe déjà pour ce jour. */
  claimed: boolean;
  /** Le TCG est utilisable (évalué par l'appelant). */
  tcgUsable: boolean;
}

export interface ChestView {
  state: ChestState;
  /** Toutes les missions du jour (au moins une) sont terminées, indépendamment du TCG. */
  missionsDone: boolean;
}

/** Clé de registre d'un coffre quotidien (la communauté et le membre sont déjà dans la clé unique du registre). */
export function dailyChestSourceId(dayKey: string): string {
  return `daily:${dayKey}`;
}

export function dailyChestView(input: ChestInput): ChestView {
  const missionsDone = allMissionsCompleted(input.missions);
  if (input.claimed) return { state: "CLAIMED", missionsDone };
  return { state: missionsDone && input.tcgUsable ? "CLAIMABLE" : "LOCKED", missionsDone };
}

/**
 * Coffre HEBDOMADAIRE PAR PALIERS (décision du propriétaire) : aucune punition, un palier non atteint ne retire rien.
 *
 * Avec n missions hebdomadaires (3 en général) :
 * - palier 1 = max(1, arrondi(2n/3)) missions terminées → 1 booster ;
 * - palier 2 = les n missions terminées → 1 booster de plus (seulement si le palier 2 exige plus que le palier 1).
 * Donc n = 3 : 2 sur 3, puis 3 sur 3 ; n = 2 : 1 sur 2, puis 2 sur 2 ; n = 1 : un seul palier (1 sur 1, 1 seul booster) ;
 * n = 0 : pas de coffre. Un coffre non ouvert à la fin de la semaine ISO Paris (lundi 00:00) est perdu sans aucune conséquence.
 */

export type WeeklyTier = 1 | 2;

export interface WeeklyTierRule {
  tier: WeeklyTier;
  /** Nombre de missions hebdomadaires terminées exigé pour ce palier. */
  required: number;
}

/** Paliers d'une semaine de `total` missions hebdomadaires : [] (aucune mission), 1 palier (n = 1) ou 2 paliers. */
export function weeklyTierRules(total: number): WeeklyTierRule[] {
  const n = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  if (n === 0) return [];
  const first = Math.max(1, Math.round((2 * n) / 3));
  if (first >= n) return [{ tier: 1, required: n }];
  return [{ tier: 1, required: first }, { tier: 2, required: n }];
}

/** Clé de registre d'un palier du coffre hebdomadaire (`weekly:AAAA-Www:p1` ou `:p2`, 18 caractères au plus). */
export function weeklyChestSourceId(weekKey: string, tier: WeeklyTier): string {
  return `weekly:${weekKey}:p${tier}`;
}

export interface WeeklyChestInput {
  missions: readonly { status: MissionState }[];
  /** Paliers déjà présents dans le registre pour cette semaine. */
  claimedTiers: readonly WeeklyTier[];
  /** Le TCG est utilisable (évalué par l'appelant). */
  tcgUsable: boolean;
}

export interface WeeklyTierView {
  tier: WeeklyTier;
  required: number;
  /** Progression affichable : min(terminées, required) sur required. */
  progress: number;
  state: ChestState;
}

export interface WeeklyChestView {
  /** Missions hebdomadaires de la semaine. */
  total: number;
  completed: number;
  tiers: WeeklyTierView[];
}

export function weeklyChestView(input: WeeklyChestInput): WeeklyChestView {
  const total = input.missions.length;
  const completed = input.missions.filter(m => m.status === "COMPLETED").length;
  const tiers = weeklyTierRules(total).map(rule => {
    const reached = completed >= rule.required;
    const state: ChestState = input.claimedTiers.includes(rule.tier) ? "CLAIMED" : reached && input.tcgUsable ? "CLAIMABLE" : "LOCKED";
    return { tier: rule.tier, required: rule.required, progress: Math.min(completed, rule.required), state };
  });
  return { total, completed, tiers };
}
