import { plural } from "@/lib/plural";
import { wallClockToInstant } from "@/lib/wallclock";

/** Règles pures du bilan de l'année : aucune lecture, aucune horloge. */

const TOP = 3;

/**
 * Seuil du bilan du SERVEUR : une soirée peut être privée, et un chiffre porté par une ou deux soirées la désignerait. Un jeu, un joueur,
 * un mois, une tablée ou le total ne sort donc qu'à partir de ce nombre de soirées distinctes.
 */
export const SERVER_MIN_NIGHTS = 3;

/**
 * Année civile de Paris dans les deux conventions du dépôt (fin exclue) : heure murale pour `Session.date`, instants réels pour les
 * colonnes d'horodatage. Les confondre ferait passer une heure du Nouvel An dans la mauvaise année.
 */
export function yearWindows(year: number) {
  const wall = { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) };
  return { wall, instant: { gte: wallClockToInstant(wall.gte), lt: wallClockToInstant(wall.lt) } };
}

/** Années proposées, de la plus récente à la plus ancienne. `first` et `now` : heure murale de Paris. */
export function recapYears(first: Date | null, now: Date): number[] {
  const last = now.getUTCFullYear();
  const start = Math.min(last, first?.getUTCFullYear() ?? last);
  return Array.from({ length: last - start + 1 }, (_, index) => last - index);
}

/** En janvier, le bilan attendu est celui de l'année qui vient de finir. */
export function defaultRecapYear(years: number[], now: Date): number {
  return now.getUTCMonth() === 0 && years.length > 1 ? years[1] : years[0];
}

export interface RecapGame { id: string; name: string; cover: string | null }

export interface Night {
  /** Heure murale de Paris. */
  at: Date;
  game: RecapGame | null;
  players: ReadonlySet<string>;
  /** Faux pour une soirée effacée par le nettoyage : ses autres joueurs ne sont plus sûrs. */
  live: boolean;
  /** Le lecteur y était. */
  withViewer?: boolean;
}

/** Une présence saisie par l'organisateur l'emporte toujours sur la participation enregistrée au moment du vote. */
export function nightPlayers(participants: readonly string[], attendance: readonly { userId: string; present: boolean }[]): Set<string> {
  const players = new Set(participants);
  for (const { userId, present } of attendance) {
    if (present) players.add(userId);
    else players.delete(userId);
  }
  return players;
}

/** Ne garde que les joueurs autorisés ; une soirée sans aucun d'eux disparaît. */
export function visibleNights(nights: readonly Night[], allowed: ReadonlySet<string>): Night[] {
  return nights.flatMap((night) => {
    const players = new Set([...night.players].filter((id) => allowed.has(id)));
    return players.size > 0 ? [{ ...night, players }] : [];
  });
}

export function topGames(nights: readonly Night[]): (RecapGame & { nights: number })[] {
  const games = new Map<string, RecapGame & { nights: number }>();
  for (const { game } of nights) {
    if (!game) continue;
    const row = games.get(game.id) ?? { ...game, nights: 0 };
    row.nights += 1;
    games.set(game.id, row);
  }
  return [...games.values()].sort((a, b) => b.nights - a.nights || a.name.localeCompare(b.name, "fr")).slice(0, TOP);
}

/** Joueurs les plus présents ; `except` : le joueur dont on lit le bilan. Ex æquo : ordre stable par identifiant. */
export function topPlayers(nights: readonly Night[], except?: string): { userId: string; nights: number }[] {
  const counts = new Map<string, number>();
  for (const { live, players } of nights) {
    if (except !== undefined && !live) continue;
    for (const id of players) if (id !== except) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts].map(([userId, count]) => ({ userId, nights: count }))
    .sort(byNights).slice(0, TOP);
}

const byNights = (a: { userId: string; nights: number }, b: { userId: string; nights: number }) => b.nights - a.nights || (a.userId < b.userId ? -1 : 1);

export interface NightMoments {
  first: { at: Date; game: string | null };
  /** `month` : 0 à 11. */
  busiest: { month: number; nights: number };
  /** Plus grande tablée, à partir de deux joueurs. */
  biggest: number | null;
}

export function nightMoments(nights: readonly Night[]): NightMoments | null {
  if (nights.length === 0) return null;
  const first = nights.reduce((a, b) => (b.at < a.at ? b : a));
  const months = Array.from({ length: 12 }, (_, month) => ({ month, nights: nights.filter((night) => night.at.getUTCMonth() === month).length }));
  const biggest = Math.max(0, ...nights.filter((night) => night.live).map((night) => night.players.size));
  return {
    first: { at: first.at, game: first.game?.name ?? null },
    busiest: months.reduce((a, b) => (b.nights > a.nights ? b : a)),
    biggest: biggest >= 2 ? biggest : null,
  };
}

export interface ServerNights {
  nights: number;
  players: number;
  games: (RecapGame & { nights: number })[];
  regulars: { userId: string; nights: number }[];
  /** `table` : taille atteinte par au moins `SERVER_MIN_NIGHTS` soirées. */
  moments: { month: { month: number; nights: number } | null; table: number | null } | null;
}

/**
 * Soirées que l'on peut dire au lecteur sans en désigner une. Celles où il n'était pas ne s'ajoutent qu'à partir de `SERVER_MIN_NIGHTS` :
 * sinon, présent à deux soirées sur trois, il déduirait tout de la troisième.
 */
function tellable(nights: readonly Night[]): readonly Night[] {
  const known = nights.filter((night) => night.withViewer);
  const told = nights.length - known.length >= SERVER_MIN_NIGHTS ? nights : known;
  return told.length >= SERVER_MIN_NIGHTS ? told : [];
}

/** Chiffres du serveur : le seuil s'applique séparément à chaque jeu, joueur, mois et taille de tablée. */
export function serverNights(nights: readonly Night[]): ServerNights {
  const all = tellable(nights);
  const games = [...new Set(all.flatMap((night) => night.game?.id ?? []))].flatMap((id) => tellable(nights.filter((night) => night.game?.id === id)));
  const regulars = [...new Set(all.flatMap((night) => [...night.players]))]
    .map((userId) => ({ userId, nights: tellable(nights.filter((night) => night.players.has(userId))).length })).filter((row) => row.nights > 0);
  const month = Array.from({ length: 12 }, (_, index) => ({ month: index, nights: tellable(nights.filter((night) => night.at.getUTCMonth() === index)).length }))
    .reduce((a, b) => (b.nights > a.nights ? b : a));
  const live = nights.filter((night) => night.live);
  const table = [...new Set(live.map((night) => night.players.size))].sort((a, b) => b - a)
    .find((size) => size >= 2 && tellable(live.filter((night) => night.players.size >= size)).length > 0) ?? null;
  return {
    nights: all.length,
    players: new Set(all.flatMap((night) => [...night.players])).size,
    games: topGames(games),
    regulars: regulars.sort(byNights).slice(0, TOP),
    moments: all.length > 0 && (month.nights > 0 || table !== null) ? { month: month.nights > 0 ? month : null, table } : null,
  };
}

const monthFormat = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long" });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long" });
export const monthLabel = (month: number) => monthFormat.format(new Date(Date.UTC(2026, month, 1)));
/** « 1er mars », « 2 mars ». */
export const dayLabel = (at: Date) => dayFormat.format(at).replace(/^1 /, "1er ");

export function counted(count: number, singular: string, pluralForm?: string): string {
  return `${count.toLocaleString("fr-FR")} ${plural(count, singular, pluralForm)}`;
}

/** Texte à coller où l'on veut : jamais le nom d'un autre joueur. */
export function shareText(title: string, lines: readonly (string | null | false)[]): string {
  return [title, ...lines.filter((line): line is string => Boolean(line)).map((line) => `• ${line}`)].join("\n");
}
