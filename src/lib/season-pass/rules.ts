import { isSeasonThemeEnabled, MANUAL_PIECES, seasonTheme, THEMED_SEASONS } from "@/lib/season-pass/theme";
import type { CraftableRarity } from "@/lib/tcg/duplicate-rules";
import type { TowerSchoolSeason } from "@/lib/tower-challenge-seasons";

/**
 * Règles PURES du pass de saison (S01) : points, paliers, récompenses. Aucune I/O. Calculs d'équilibrage : docs/PASS_SAISON.md.
 *
 * Gratuit, sans série ni pénalité : les points d'une saison ne baissent jamais. Ils ne sont pas stockés, ils se recalculent depuis ce que
 * GameNight enregistre déjà : allumer le pass en cours de saison compte donc tout ce qui a été enregistré depuis son début.
 */

export const SEASON_PASS_TIERS = 30;

/** Points par palier (décision du 23/12/2026) : 30 en S1, S2 et S3 (900 au total), 20 l'été (600), deux fois plus court. */
export function pointsPerTier(season: Pick<TowerSchoolSeason, "name">): number {
  return season.name.startsWith("Été") ? 20 : 30;
}

/** Points par action (règles de Maxime). */
export const SEASON_PASS_POINTS = {
  dailyMissions: 10,
  weeklyMissions: 30,
  validatedSessions: 40,
  floors: 20,
} as const;

/** Ce qu'un membre a fait pendant la saison. */
export type SeasonPassActivity = Record<keyof typeof SEASON_PASS_POINTS, number>;

export const NO_ACTIVITY: SeasonPassActivity = { dailyMissions: 0, weeklyMissions: 0, validatedSessions: 0, floors: 0 };

const ACTIVITIES = Object.keys(SEASON_PASS_POINTS) as (keyof SeasonPassActivity)[];

export function seasonPassPoints(activity: SeasonPassActivity): number {
  return ACTIVITIES.reduce((sum, key) => sum + activity[key] * SEASON_PASS_POINTS[key], 0);
}

/** Dernier palier atteint, de 0 à `SEASON_PASS_TIERS`. */
export function reachedTier(points: number, perTier: number): number {
  return Math.min(SEASON_PASS_TIERS, Math.floor(points / perTier));
}

export type SeasonPassReward =
  | { kind: "BOOSTER"; amount: 1 }
  | { kind: "FRAGMENTS"; amount: number; rarity: CraftableRarity }
  | { kind: "XP"; amount: number }
  /** Sans `itemId`, place réservée : cosmétique pas encore choisi par Maxime. Bloquée : ni récupérable, ni donnée en fin de saison. */
  | { kind: "COSMETIC"; itemId?: string };

const booster: SeasonPassReward = { kind: "BOOSTER", amount: 1 };
const cosmetic: SeasonPassReward = { kind: "COSMETIC" };
const xp = (amount: number): SeasonPassReward => ({ kind: "XP", amount });
const fragments = (rarity: CraftableRarity, amount: number): SeasonPassReward => ({ kind: "FRAGMENTS", rarity, amount });

/**
 * Récompense de chaque palier (l'indice 0 est le palier 1) : 10 boosters, 10 fragments, 7 XP, 3 cosmétiques (10, 20, 30).
 * Quantités validées le 23/12/2026 : 600 XP ; de quoi fabriquer 3 communes, 3 rares et 1 épique.
 */
export const SEASON_PASS_REWARDS: readonly SeasonPassReward[] = [
  booster, fragments("COMMON", 10), xp(50), booster, fragments("COMMON", 10), booster, fragments("COMMON", 10), xp(50), booster, cosmetic,
  fragments("RARE", 25), booster, xp(75), fragments("RARE", 25), booster, fragments("RARE", 50), booster, xp(75), fragments("RARE", 50), cosmetic,
  booster, fragments("EPIC", 50), xp(100), booster, fragments("EPIC", 50), xp(100), booster, fragments("EPIC", 100), xp(150), cosmetic,
];

/** Cosmétiques choisis par Maxime (24/12/2026), par nom de saison puis par palier. Identifiants de `PROFILE_COSMETICS`, jamais en vente. */
export const SEASON_PASS_COSMETICS: Readonly<Record<string, Readonly<Record<number, string>>>> = {
  "S1 · 2026-2027": { 10: "aura-compagnon", 20: "fx-confetti", 30: "aura-comete" },
};

/** Pièce d'un palier à cosmétique : choisie à la main (`data/pass-saisons.json`), sinon celle du code, sinon celle du thème allumé. */
function passCosmetic(season: string, tier: number): string | undefined {
  return MANUAL_PIECES[season]?.[tier] ?? SEASON_PASS_COSMETICS[season]?.[tier]
    ?? (isSeasonThemeEnabled() && THEMED_SEASONS.includes(season) ? seasonTheme(season)?.pieces[tier]?.id : undefined);
}

/** Les 30 récompenses d'une saison : les mêmes partout, sauf les cosmétiques. */
export function seasonPassRewards({ name }: Pick<TowerSchoolSeason, "name">): readonly SeasonPassReward[] {
  return SEASON_PASS_REWARDS.map((reward, index) => (reward.kind === "COSMETIC" ? { ...reward, itemId: passCosmetic(name, index + 1) } : reward));
}

/** Récompense d'un palier, `null` s'il n'existe pas. */
export function rewardOfTier(tier: number, rewards: readonly SeasonPassReward[]): SeasonPassReward | null {
  return rewards[tier - 1] ?? null;
}

export type GrantableReward = Exclude<SeasonPassReward, { kind: "COSMETIC" }> | { kind: "COSMETIC"; itemId: string };

/** Un cosmétique attend d'être choisi ; un booster ou des fragments attendent que le jeu de cartes soit ouvert. */
export function isGrantable(reward: SeasonPassReward, tcgEnabled: boolean): reward is GrantableReward {
  if (reward.kind === "COSMETIC") return Boolean(reward.itemId);
  return reward.kind === "XP" || tcgEnabled;
}

export type SeasonPassTierState = "LOCKED" | "BLOCKED" | "CLAIMABLE" | "CLAIMED";

export interface SeasonPassTierView {
  tier: number;
  pointsRequired: number;
  reward: SeasonPassReward;
  /** `LOCKED` : pas assez de points. `BLOCKED` : récompense pas encore disponible, quels que soient les points. */
  state: SeasonPassTierState;
}

export function seasonPassTiers(points: number, perTier: number, claimedTiers: ReadonlySet<number>, tcgEnabled: boolean, rewards: readonly SeasonPassReward[]): SeasonPassTierView[] {
  const reached = reachedTier(points, perTier);
  return rewards.map((reward, index) => {
    const tier = index + 1;
    const state = claimedTiers.has(tier) ? "CLAIMED" : !isGrantable(reward, tcgEnabled) ? "BLOCKED" : tier <= reached ? "CLAIMABLE" : "LOCKED";
    return { tier, pointsRequired: tier * perTier, reward, state };
  });
}
