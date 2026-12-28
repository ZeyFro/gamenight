import type { Rng } from "@/lib/tcg/booster-rules";
import {
  DAILY_MISSION_COUNT,
  WEEKLY_MISSION_COUNT,
  eligibleMissionTypes,
  targetChoices,
  type MissionContext,
  type MissionScopeName,
  type MissionTypeDef,
} from "./catalog";

/**
 * Tirage PUR des missions d'une période (R08, PR 2/4) : aucune I/O, aucune lecture d'environnement, générateur injecté.
 *
 * Un type n'apparaît qu'UNE fois par période et par portée. Les types de réserve (`reserve` du catalogue) ne sont tirés que lorsque
 * les autres types ne suffisent pas. Si le tout reste sous le nombre visé, on accepte MOINS de missions.
 */

export interface DrawnMission {
  slot: number;
  missionType: string;
  target: number;
}

export function missionCountForScope(scope: MissionScopeName): number {
  return scope === "DAILY" ? DAILY_MISSION_COUNT : WEEKLY_MISSION_COUNT;
}

function pickIndex(length: number, rng: Rng): number {
  const raw = Math.floor(rng() * length);
  return Math.min(length - 1, Math.max(0, Number.isFinite(raw) ? raw : 0));
}

/** Tire un élément selon des poids entiers > 0 (`rng` dans [0, 1)). */
export function pickWeighted<T>(items: readonly T[], weightOf: (item: T) => number, rng: Rng): T | null {
  const total = items.reduce((sum, item) => sum + weightOf(item), 0);
  if (items.length === 0 || total <= 0) return null;
  let roll = Math.min(Math.max(rng(), 0), 1 - Number.EPSILON) * total;
  for (const item of items) {
    roll -= weightOf(item);
    if (roll < 0) return item;
  }
  return items[items.length - 1];
}

/** Cible tirée uniformément parmi celles de la plage que ce joueur peut atteindre (`maxTarget`) ; `null` s'il n'y en a aucune. */
export function drawTarget(def: MissionTypeDef, scope: MissionScopeName, ctx: MissionContext, rng: Rng): number | null {
  const max = def.maxTarget?.(ctx) ?? Infinity;
  const choices = targetChoices(def, scope).filter(target => target <= max);
  return choices.length === 0 ? null : choices[pickIndex(choices.length, rng)];
}

/** Jusqu'à `count` missions sans doublon de type, emplacements 0, 1, 2… dans l'ordre de tirage. */
export function drawMissions(
  scope: MissionScopeName, ctx: MissionContext, rng: Rng, count: number = missionCountForScope(scope),
): DrawnMission[] {
  const eligible = eligibleMissionTypes(scope, ctx);
  const pool = eligible.filter(d => !d.reserve?.includes(scope));
  const reserve = eligible.filter(d => d.reserve?.includes(scope));
  const out: DrawnMission[] = [];
  while (out.length < count && (pool.length > 0 || reserve.length > 0)) {
    if (pool.length === 0) pool.push(...reserve.splice(0));
    const def = pickWeighted(pool, d => d.weights[scope] ?? 0, rng);
    if (!def) break;
    pool.splice(pool.indexOf(def), 1);
    const target = drawTarget(def, scope, ctx, rng);
    if (target === null) continue;
    out.push({ slot: out.length, missionType: def.id, target });
  }
  return out;
}
