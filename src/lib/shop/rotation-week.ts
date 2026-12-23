import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";
import { weekKeyOfDayKey } from "@/lib/missions/rules";

/**
 * Semaine de la boutique tournante (V03) : PURE, aucune I/O. Une semaine va du lundi 00:00 (Europe/Paris) au dimanche 23:59:59.999,
 * `endsAt` étant le lundi 00:00 suivant (exclusif). Jamais d'UTC naïf : les semaines du changement d'heure durent 167 h ou 169 h.
 * La clé est la semaine ISO « AAAA-Www » du jour civil Paris, la MÊME que celle des missions (`weekKeyOfDayKey`), ex. « 2026-W52 ».
 * Heure de changement = minuit du lundi (décision de Maxime, docs/BOUTIQUE_ROTATION.md).
 */

export interface ShopWeek {
  weekKey: string;
  startsAt: Date;
  /** Début de la semaine suivante (exclusif). */
  endsAt: Date;
  /** Millisecondes réelles jusqu'à `endsAt`, jamais négatif. */
  msRemaining: number;
}

export const SHOP_WEEK_KEY_PATTERN = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

function dayKeyParts(dayKey: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!m) throw new Error(`Clé de jour invalide : ${dayKey}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function addDays(dayKey: string, days: number): string {
  const [y, m, d] = dayKeyParts(dayKey);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Instant du premier moment du jour civil Paris `dayKey` (00:00 Paris : UTC+1 en hiver, UTC+2 en été ; le changement d'heure a lieu à 02:00/03:00, jamais à minuit). */
function parisMidnight(dayKey: string): Date {
  const [y, m, d] = dayKeyParts(dayKey);
  const utcMidnight = Date.UTC(y, m - 1, d);
  for (const offsetHours of [2, 1]) {
    const candidate = new Date(utcMidnight - offsetHours * HOUR_MS);
    if (getTowerParisDayKey(candidate) === dayKey && getTowerParisDayKey(new Date(candidate.getTime() - 1)) !== dayKey) return candidate;
  }
  throw new Error(`Minuit Europe/Paris introuvable pour ${dayKey}`);
}

function mondayOf(dayKey: string): string {
  const [y, m, d] = dayKeyParts(dayKey);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = dimanche
  return addDays(dayKey, -((weekday + 6) % 7));
}

function weekFromMonday(monday: string, now: Date): ShopWeek {
  const startsAt = parisMidnight(monday);
  const endsAt = parisMidnight(addDays(monday, 7));
  return { weekKey: weekKeyOfDayKey(monday), startsAt, endsAt, msRemaining: Math.max(0, endsAt.getTime() - now.getTime()) };
}

/** Semaine de la boutique qui contient `now`. */
export function getShopWeek(now: Date): ShopWeek {
  if (!Number.isFinite(now.getTime())) throw new Error("Date invalide");
  return weekFromMonday(mondayOf(getTowerParisDayKey(now)), now);
}

/** Semaine PRÉCÉDENTE : se termine au `startsAt` de la semaine courante. */
export function getPreviousShopWeek(now: Date): ShopWeek {
  if (!Number.isFinite(now.getTime())) throw new Error("Date invalide");
  return weekFromMonday(addDays(mondayOf(getTowerParisDayKey(now)), -7), now);
}

/** Semaine SUIVANTE (aperçu) : démarre à `endsAt` de la semaine courante ; `msRemaining` y est calculé jusqu'à SA fin. L'aperçu affiche `startsAt`. */
export function getNextShopWeek(now: Date): ShopWeek {
  if (!Number.isFinite(now.getTime())) throw new Error("Date invalide");
  return weekFromMonday(addDays(mondayOf(getTowerParisDayKey(now)), 7), now);
}
