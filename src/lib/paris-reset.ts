import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";

/**
 * Prochaines remises à zéro en heure de Paris (compte à rebours des écrans) : plafonds du jour et missions du jour à minuit, missions
 * de la semaine le lundi à minuit. Règles pures. Le changement d'heure est pris en compte : un jour peut durer 23 h ou 25 h.
 */

const HOUR_MS = 3_600_000;

/** Minuit Paris qui ouvre le jour civil situé `days` jours après celui de `now`. Paris est à UTC+2 l'été et UTC+1 l'hiver. */
function parisMidnightAfter(now: Date, days: number): Date {
  const [year, month, day] = getTowerParisDayKey(now).split("-").map(Number);
  const utcMidnight = Date.UTC(year, month - 1, day + days);
  const summer = new Date(utcMidnight - 2 * HOUR_MS);
  const targetKey = new Date(utcMidnight).toISOString().slice(0, 10);
  return getTowerParisDayKey(summer) === targetKey ? summer : new Date(utcMidnight - HOUR_MS);
}

/** Prochain minuit à Paris, strictement après `now`. */
export function nextParisMidnight(now: Date): Date {
  return parisMidnightAfter(now, 1);
}

/** Prochain lundi 00:00 à Paris, strictement après `now` (début de la semaine ISO suivante). */
export function nextParisMonday(now: Date): Date {
  const weekday = new Date(Date.parse(getTowerParisDayKey(now))).getUTCDay(); // 0 = dimanche
  return parisMidnightAfter(now, weekday === 0 ? 1 : 8 - weekday);
}
