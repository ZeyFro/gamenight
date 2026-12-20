import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";
import type { MissionScopeName } from "./catalog";

/**
 * Règles PURES des missions (R08) : clés de période, progression, transition d'état. Aucune I/O, aucune lecture d'environnement.
 * Principe : une mission non terminée n'a AUCUNE conséquence (ni série qui casse, ni pénalité) ; elle expire avec sa période et la
 * période suivante en génère de nouvelles.
 */

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Jour civil Europe/Paris (AAAA-MM-JJ) : jours de 23 h et 25 h inclus (même clé que les boosters et l'XP Steam). */
export function missionDayKey(date: Date): string {
  return getTowerParisDayKey(date);
}

/**
 * Semaine ISO 8601 (lundi → dimanche) du jour civil Paris de `date`, « AAAA-Www ». L'année est celle du jeudi de la semaine :
 * le 29/12/2025 est en 2026-W01, le 1/1/2027 en 2026-W53.
 */
export function missionWeekKey(date: Date): string {
  return weekKeyOfDayKey(missionDayKey(date));
}

export function weekKeyOfDayKey(dayKey: string): string {
  const m = DAY_KEY.exec(dayKey);
  if (!m) throw new Error(`Clé de jour invalide : ${dayKey}`);
  const day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const isoWeekday = day.getUTCDay() === 0 ? 7 : day.getUTCDay();
  // Jeudi de la même semaine ISO.
  const thursday = new Date(day.getTime() + (4 - isoWeekday) * 86_400_000);
  const year = thursday.getUTCFullYear();
  const dayOfYear = Math.round((thursday.getTime() - Date.UTC(year, 0, 1)) / 86_400_000);
  const week = Math.floor(dayOfYear / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function missionPeriodKey(scope: MissionScopeName, date: Date): string {
  return scope === "DAILY" ? missionDayKey(date) : missionWeekKey(date);
}

export type MissionState = "ACTIVE" | "COMPLETED";

export interface MissionProgressInput {
  target: number;
  progress: number;
  status: MissionState;
}

export interface MissionProgressResult {
  progress: number;
  status: MissionState;
  /** Vrai seulement à la transition ACTIVE → COMPLETED de CET appel (jamais deux fois : sert à n'annoncer qu'une fois). */
  completedNow: boolean;
}

/**
 * Applique un incrément. Progression entière, bornée à [0, cible] ; un incrément négatif, nul ou non fini est ignoré ; une mission
 * COMPLETED ne change plus jamais (ni progression, ni état) : pas de régression, appel rejoué sans effet.
 */
export function applyMissionProgress(input: MissionProgressInput, delta: number): MissionProgressResult {
  if (input.status === "COMPLETED") return { progress: input.progress, status: "COMPLETED", completedNow: false };
  const safeDelta = Number.isFinite(delta) ? Math.max(0, Math.floor(delta)) : 0;
  const progress = Math.min(input.target, Math.max(0, input.progress) + safeDelta);
  if (progress >= input.target) return { progress: input.target, status: "COMPLETED", completedNow: true };
  return { progress, status: "ACTIVE", completedNow: false };
}

/** Pourcentage affichable, borné à 0–100. */
export function missionPercent(progress: number, target: number): number {
  if (target <= 0) return 0;
  return Math.max(0, Math.min(100, Math.floor((progress / target) * 100)));
}

/** Vrai quand toutes les missions d'une liste non vide sont terminées (coffre du jour, PR3). Une liste vide ne complète rien. */
export function allMissionsCompleted(missions: readonly { status: MissionState }[]): boolean {
  return missions.length > 0 && missions.every(m => m.status === "COMPLETED");
}
