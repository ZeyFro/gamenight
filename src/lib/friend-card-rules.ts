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

/**
 * Jours (heure de Paris) où les deux ont un résultat à la MÊME soirée. Soirée effacée par le nettoyage (`sessionId` nul) :
 * reconnue par sa date et son jeu. Contre la fabrication de soirées, choix prudent :
 * - un résultat saisi avant la date de la soirée ne compte pas ;
 * - au plus un jour compté par jour de saisie (le plus récent) ;
 * - un jour de soirée compte une fois.
 */
export function sharedEveningDays(mine: readonly PlayedResult[], theirs: readonly PlayedResult[]): string[] {
  const played = (rows: readonly PlayedResult[]) => rows.flatMap((row) => {
    const entered = toWallClock(row.enteredAt);
    if (!row.at || row.at >= entered) return [];
    return [{ key: row.sessionId ?? `${row.at.getTime()}:${row.gameId}`, day: dayOf(row.at), entryDay: dayOf(entered) }];
  });
  const other = new Map(played(theirs).map((row) => [row.key, row.entryDay]));
  const shared = played(mine).flatMap(({ key, day, entryDay }) => {
    const theirDay = other.get(key);
    // La plus tardive des deux saisies : les deux amis obtiennent ainsi le même compte.
    return theirDay ? [{ day, entryDay: theirDay > entryDay ? theirDay : entryDay }] : [];
  });
  const days = new Set<string>();
  const entries = new Set<string>();
  for (const { day, entryDay } of shared.sort((a, b) => b.day.localeCompare(a.day) || a.entryDay.localeCompare(b.entryDay))) {
    if (days.has(day) || entries.has(entryDay)) continue;
    days.add(day);
    entries.add(entryDay);
  }
  return [...days].sort();
}

/** Titre en duo alors que la carte est éteinte : à ne pas annoncer (un titre déjà gagné reste possédé). */
export function isClosedDuoReward(item: Pick<ProfileCosmetic, "acquisition">, env: NodeJS.ProcessEnv = process.env): boolean {
  return item.acquisition.mode === "EARNED" && item.acquisition.rule.type === "duoEvenings" && !isFriendCardEnabled(env);
}
