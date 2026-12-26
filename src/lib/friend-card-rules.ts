import { isFriendsEnabled } from "@/lib/friends-rules";
import { toWallClock } from "@/lib/wallclock";
import type { ProfileCosmetic } from "@/lib/profile-cosmetics";

/**
 * R09 — carte d'amitié et titres en duo (voir docs/CARTE_AMITIE.md). Module pur, sans accès base.
 * Éteint par défaut ; exige aussi `POTES_FRIENDS_ENABLED` : sans lui, tout membre visible passe pour « ami ».
 */
export function isFriendCardEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.FRIEND_CARD_ENABLED === "true" && isFriendsEnabled(env);
}

/** Paliers : nombre de jours où les deux ont joué ensemble. Valeurs proposées, à valider par Maxime. */
export const FRIEND_TIERS = [
  { min: 0, name: "Nouvelle rencontre", titleId: null },
  { min: 3, name: "Compagnons de jeu", titleId: "ptitle-duo-compagnons" },
  { min: 10, name: "Binôme", titleId: "ptitle-duo-binome" },
  { min: 25, name: "Inséparables", titleId: "ptitle-duo-inseparables" },
] as const;

export function friendTierIndex(evenings: number): number {
  return FRIEND_TIERS.reduce((best, tier, index) => (evenings >= tier.min ? index : best), 0);
}

/** Un résultat de soirée confirmé : `at` = date de la soirée (heure murale de Paris), `enteredAt` = instant de la saisie. */
export type PlayedResult = { sessionId: string | null; gameId: string | null; at: Date | null; enteredAt: Date };

const dayOf = (wall: Date) => wall.toISOString().slice(0, 10);
const HOUR = 60 * 60 * 1000;
/** Une soirée jouée en avance : résultats acceptés jusqu'à ce délai avant l'heure prévue. */
const EARLY_ENTRY_MS = 2 * HOUR;
/** Saisie « à temps » : le soir même ou le lendemain, au plus ce délai après l'heure prévue. */
const ON_TIME_MS = 24 * HOUR;
/** Soirée effacée : les résultats d'une même soirée sont enregistrés par la même action, donc à quelques instants près. */
const SAME_SUBMIT_MS = 5 * 60 * 1000;

/**
 * Jours (heure de Paris) où les deux ont un résultat à la MÊME soirée. Soirée effacée par le nettoyage (`sessionId` nul) :
 * reconnue par sa date, son jeu et un
 * enregistrement des deux résultats à 5 min près (deux soirées séparées à la même heure ne se confondent pas). Contre la fabrication de soirées, choix prudent :
 * - un résultat saisi plus de 2 h avant l'heure prévue ne compte pas ;
 * - saisies en retard (plus de 24 h après) : au plus un jour compté par jour de saisie (le plus récent) ;
 * - un jour de soirée compte une fois.
 */
export function sharedEveningDays(mine: readonly PlayedResult[], theirs: readonly PlayedResult[]): string[] {
  const played = (rows: readonly PlayedResult[]) => rows.flatMap((row) => {
    const entered = toWallClock(row.enteredAt);
    if (!row.at || row.at.getTime() - entered.getTime() > EARLY_ENTRY_MS) return [];
    return [{ purged: !row.sessionId, key: row.sessionId ?? `${row.at.getTime()}:${row.gameId}`, at: row.at, entered }];
  });
  const other = played(theirs);
  const shared = played(mine).flatMap(({ purged, key, at, entered }) => {
    const theirEntry = other.find((row) => row.key === key && (!purged || Math.abs(row.entered.getTime() - entered.getTime()) <= SAME_SUBMIT_MS))?.entered;
    if (!theirEntry) return [];
    // La plus tardive des deux saisies : les deux amis obtiennent ainsi le même compte.
    const last = theirEntry > entered ? theirEntry : entered;
    return [{ day: dayOf(at), lateEntryDay: last.getTime() - at.getTime() > ON_TIME_MS ? dayOf(last) : "" }];
  });
  const days = new Set<string>();
  const lateEntries = new Set<string>();
  // Les saisies à temps ("") d'abord : elles ne consomment pas le quota des saisies en retard.
  shared.sort((a, b) => Number(a.lateEntryDay !== "") - Number(b.lateEntryDay !== "") || b.day.localeCompare(a.day) || a.lateEntryDay.localeCompare(b.lateEntryDay));
  for (const { day, lateEntryDay } of shared) {
    if (days.has(day) || lateEntries.has(lateEntryDay)) continue;
    days.add(day);
    if (lateEntryDay) lateEntries.add(lateEntryDay);
  }
  return [...days].sort();
}

/** Titre en duo alors que la carte est éteinte : à ne pas annoncer (un titre déjà gagné reste possédé). */
export function isClosedDuoReward(item: Pick<ProfileCosmetic, "acquisition">, env: NodeJS.ProcessEnv = process.env): boolean {
  return item.acquisition.mode === "EARNED" && item.acquisition.rule.type === "duoEvenings" && !isFriendCardEnabled(env);
}
