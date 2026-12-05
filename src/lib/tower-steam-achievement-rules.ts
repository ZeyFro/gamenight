// Tower : défis « succès Steam réels » (PR 1/3). Règles pures de sélection et de mise en forme, sans Steam ni base
// (le réseau et le cache vivent dans `tower-steam-achievement-catalogue.ts`).
import { TOWER_CHALLENGE_TITLE_MAX } from "@/lib/tower-challenge-title";

/** Rareté mondiale acceptée : faisable (pas trop rare) mais pas trivial (pas déjà acquis par presque tout le monde). */
export const TOWER_STEAM_ACHIEVEMENT_MIN_RARITY_PERCENT = 5;
export const TOWER_STEAM_ACHIEVEMENT_MAX_RARITY_PERCENT = 50;

export type SteamAchievementEntry = {
  apiname: string;
  name: string;
  description: string;
  /** Taux de déblocage mondial, 0 à 100. */
  percent: number;
};

/**
 * Choisit, parmi le schéma d'un jeu, un succès que le joueur n'a pas encore débloqué, dont la rareté mondiale est
 * comprise entre `TOWER_STEAM_ACHIEVEMENT_MIN_RARITY_PERCENT` et `TOWER_STEAM_ACHIEVEMENT_MAX_RARITY_PERCENT`. Choix
 * déterministe (demandé pour les tests) : le plus proche de 25 %, puis `apiname` croissant en cas d'égalité stricte.
 */
export function pickEligibleSteamAchievement(
  entries: readonly SteamAchievementEntry[],
  unlockedApiNames: ReadonlySet<string>,
): SteamAchievementEntry | null {
  const eligible = entries.filter(
    (entry) =>
      !unlockedApiNames.has(entry.apiname) &&
      entry.percent >= TOWER_STEAM_ACHIEVEMENT_MIN_RARITY_PERCENT &&
      entry.percent <= TOWER_STEAM_ACHIEVEMENT_MAX_RARITY_PERCENT,
  );
  if (!eligible.length) return null;
  const sorted = [...eligible].sort((a, b) => {
    const distance = Math.abs(a.percent - 25) - Math.abs(b.percent - 25);
    return distance !== 0 ? distance : a.apiname.localeCompare(b.apiname);
  });
  return sorted[0];
}

/**
 * Étages selon la rareté mondiale (décision produit, cahier de cette PR) : > 30 % → 1 étage ; 10–30 % → 2 étages ;
 * < 10 % → 3 étages. La sélection ci-dessus borne déjà la rareté à 5–50 %, donc en pratique seuls 2 ou 3 étages sont
 * jamais versés par ce mécanisme ; le palier à 1 étage reste documenté pour toute évolution future du bornage.
 */
export function towerFloorsForAchievementRarity(percent: number): 1 | 2 | 3 {
  if (percent > 30) return 1;
  if (percent >= 10) return 2;
  return 3;
}

/** "Débloque le succès « <nom> »", ≤ 60 caractères : seul le nom du succès est tronqué (jamais le reste du gabarit). */
export function buildSteamAchievementChallengeTitle(name: string): string {
  const prefix = "Débloque le succès « ";
  const suffix = " »";
  const budget = TOWER_CHALLENGE_TITLE_MAX - prefix.length - suffix.length;
  const trimmed = name.trim();
  if (trimmed.length <= budget) return prefix + trimmed + suffix;
  if (budget <= 1) return (prefix + trimmed + suffix).slice(0, TOWER_CHALLENGE_TITLE_MAX);
  return prefix + trimmed.slice(0, budget - 1).trimEnd() + "…" + suffix;
}

/** Objectif affiché : la description Steam telle que renvoyée, sinon une phrase de repli jamais vide. */
export function buildSteamAchievementObjective(description: string): string {
  const trimmed = description.trim();
  return trimmed.length ? trimmed : "Débloque ce succès Steam.";
}
