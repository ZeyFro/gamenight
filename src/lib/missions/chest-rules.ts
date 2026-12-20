import type { MissionState } from "./rules";
import { allMissionsCompleted } from "./rules";

/**
 * Règles PURES du coffre de complétion QUOTIDIEN (R08, PR 3/4) : aucune I/O, aucune lecture d'environnement.
 *
 * - Ouvrable quand TOUTES les missions du jour existantes sont terminées, et qu'il y en a AU MOINS une. Avec moins de 3 missions
 *   éligibles (joueur sans Steam partagé ni TCG), le coffre s'ouvre quand toutes celles qui existent sont faites (décision produit).
 * - Une seule ouverture par jour civil Paris. Un coffre non ouvert n'expire pas de façon punitive : il reste ouvrable tant que le
 *   jour n'est pas passé, puis il est simplement perdu, sans aucune conséquence (ni série, ni pénalité, ni trace).
 * - Pas de coffre hebdomadaire (hors cahier).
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
