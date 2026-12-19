/** Un élément est « Nouveau » s'il a moins de 48 h (retour audit du 18/12). */
export const WHATS_NEW_BADGE_WINDOW_MS = 48 * 60 * 60 * 1000;

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** Vrai quand `date` a strictement moins de 48 h à `now` (horloge injectée, jamais `new Date()` ici). */
export function isWhatsNewRecent(date: Date, now: Date): boolean {
  const age = now.getTime() - date.getTime();
  return age < WHATS_NEW_BADGE_WINDOW_MS;
}

const ABSOLUTE_FORMAT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

/**
 * Date d'un élément du bloc : relative sous 24 h (« il y a 3 h »), absolue ensuite (« 16 déc., 14:05 »),
 * toujours en fuseau Europe/Paris. Une date dans le futur (décalage d'horloge) tombe sur l'absolu.
 */
export function formatWhatsNewDate(date: Date, now: Date): string {
  const age = now.getTime() - date.getTime();
  if (age >= 0 && age < HOUR_MS) {
    const minutes = Math.max(1, Math.floor(age / MINUTE_MS));
    return `il y a ${minutes} min`;
  }
  if (age >= 0 && age < 24 * HOUR_MS) return `il y a ${Math.floor(age / HOUR_MS)} h`;
  return ABSOLUTE_FORMAT.format(date);
}
