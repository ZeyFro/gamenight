/**
 * Noms lisibles des fils Discord (soirées, tournois). Fonctions PURES : aucun accès base ni Discord.
 *
 * Discord limite le nom d'un fil à 100 caractères. Le nom est nettoyé (pas de saut de ligne, de mention, de lien ni de mise en
 * forme) et le LIBELLÉ est raccourci avant la date, pour que la date reste toujours visible.
 */
export const THREAD_NAME_MAX_LENGTH = 100;
export const NEUTRAL_SESSION_THREAD_LABEL = "Soirée";

function clean(value: string): string {
  return value.replace(/[\r\n\t/\\#@:`*_~|<>[\]]/g, " ").replace(/\s+/g, " ").trim();
}

/** « lun. 7 déc. 21:00 » : jour court, jour, mois court, heure. `date` est l'heure MURALE de Paris stockée (lue en UTC, voir wallclock.ts). */
export function formatThreadDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")} ${part("hour")}:${part("minute")}`.replace(/\s+/g, " ").trim();
}

/** « Soirée des potes · lun. 7 déc. 21:00 » : nom de soirée, sinon jeu retenu, sinon libellé neutre ; puis la date. */
export function buildSessionThreadName(input: { gameName?: string | null; title?: string | null; date: Date }): string {
  const date = formatThreadDate(input.date);
  const label = clean(input.title ?? "") || clean(input.gameName ?? "") || NEUTRAL_SESSION_THREAD_LABEL;
  const room = THREAD_NAME_MAX_LENGTH - date.length - 3;
  return `${label.slice(0, Math.max(room, 1)).trim()} · ${date}`;
}

/** « Tournoi · Coupe d'hiver » (titre du tournoi nettoyé et raccourci). */
export function buildTournamentThreadName(input: { name?: string | null }): string {
  const prefix = "Tournoi";
  const label = clean(input.name ?? "");
  if (!label) return prefix;
  return `${prefix} · ${label}`.slice(0, THREAD_NAME_MAX_LENGTH).trim();
}
