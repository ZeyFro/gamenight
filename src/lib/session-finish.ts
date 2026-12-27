import { toWallClock } from "@/lib/wallclock";

/** On peut commencer un peu en avance : terminer et saisir les résultats ouvre 2 h avant l'heure prévue. */
export const SESSION_EARLY_FINISH_MS = 2 * 60 * 60 * 1000;

export const SESSION_TOO_EARLY_MESSAGE =
  "Cette soirée n'a pas encore commencé : tu pourras la terminer et saisir les résultats à partir de 2 h avant l'heure prévue.";

/**
 * Dernière date de soirée (heure murale de Paris, comme `Session.date`) que l'on peut déjà terminer. Les 2 h sont
 * ajoutées à l'instant réel avant conversion : elles restent 2 h la nuit d'un changement d'heure.
 */
export function latestFinishableDate(now: Date = new Date()): Date {
  return toWallClock(new Date(now.getTime() + SESSION_EARLY_FINISH_MS));
}

export function isSessionTooEarly(date: Date, now: Date = new Date()): boolean {
  return date.getTime() > latestFinishableDate(now).getTime();
}
