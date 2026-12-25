import { isFriendsEnabled } from "@/lib/friends-rules";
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

/** Un résultat de soirée confirmé. `day` : jour à l'heure de Paris (`AAAA-MM-JJ`), la date de soirée étant une heure murale. */
export type PlayedResult = { sessionId: string | null; gameId: string | null; at: Date | null };

/**
 * Jours distincts où les deux ont un résultat à la MÊME soirée. Soirée effacée par le nettoyage (`sessionId` nul) :
 * reconnue par sa date et son jeu. Un jour compte une fois, pour que créer des soirées à la chaîne ne serve à rien.
 */
export function sharedEveningDays(mine: readonly PlayedResult[], theirs: readonly PlayedResult[]): string[] {
  const key = (row: PlayedResult) => row.sessionId ?? (row.at ? `${row.at.getTime()}:${row.gameId}` : null);
  const keys = new Set(theirs.flatMap((row) => key(row) ?? []));
  const days = mine.flatMap((row) => {
    const own = key(row);
    return own && keys.has(own) && row.at ? [row.at.toISOString().slice(0, 10)] : [];
  });
  return [...new Set(days)].sort();
}

/** Titre en duo alors que la carte est éteinte : à ne pas annoncer (un titre déjà gagné reste possédé). */
export function isClosedDuoReward(item: Pick<ProfileCosmetic, "acquisition">, env: NodeJS.ProcessEnv = process.env): boolean {
  return item.acquisition.mode === "EARNED" && item.acquisition.rule.type === "duoEvenings" && !isFriendCardEnabled(env);
}
