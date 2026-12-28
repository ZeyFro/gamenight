import { isSeasonThemeEnabled, seasonTheme } from "@/lib/season-pass/theme";
import { prisma } from "@/lib/prisma";
import { isMemberOfCommunity } from "@/lib/community-isolation";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { lockCommunityProgress } from "@/lib/member-stats";
import { isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";
import { creditBoosterInTx } from "@/lib/tcg/booster-service";
import { isTcgEnabled } from "@/lib/tcg/config";
import { addFragments } from "@/lib/tcg/duplicate-service";
import { getTowerSchoolSeason, getTowerSeasonProgress, type TowerSchoolSeason } from "@/lib/tower-challenge-seasons";
import { awardXp } from "@/lib/xp-actions";
import { readSeasonPassActivity } from "./activity";
import { isSeasonPassEnabled } from "./config";
import {
  isGrantable, NO_ACTIVITY, pointsPerTier, reachedTier, rewardOfTier, SEASON_PASS_REWARDS, seasonPassPoints, seasonPassRewards, seasonPassTiers,
  type GrantableReward, type SeasonPassActivity, type SeasonPassReward, type SeasonPassTierView,
} from "./rules";

/**
 * Pass de saison (S01) : lecture et récupération des paliers. Écran : `/pass` (V6).
 * Éteint (`SEASON_PASS_ENABLED`), aucune lecture ni écriture en base.
 */

export interface SeasonPassMember {
  userId: string;
  communityId: string;
}

export type SeasonPassScreen =
  | { state: "disabled" }
  | { state: "not_member" }
  | {
      state: "ok";
      season: { name: string; startAt: Date; endAt: Date; daysLeft: number; theme?: { name: string; colors: readonly [string, string] } };
      points: number;
      tier: number;
      activity: SeasonPassActivity;
      tiers: SeasonPassTierView[];
    };

/** Récompenses de la saison. Personnalisation du profil éteinte : un cosmétique ne pourrait pas être porté, sa place reste donc bloquée. */
export function openSeasonPassRewards(season: Pick<TowerSchoolSeason, "name">): readonly SeasonPassReward[] {
  return isProfileCustomizationEnabled() ? seasonPassRewards(season) : SEASON_PASS_REWARDS;
}

function themeOf(season: string) {
  const theme = isSeasonThemeEnabled() ? seasonTheme(season) : null;
  return theme ? { theme: { name: theme.name, colors: theme.colors } } : {};
}

async function memberActivity({ userId, communityId }: SeasonPassMember, season: TowerSchoolSeason): Promise<SeasonPassActivity> {
  return (await readSeasonPassActivity(communityId, season, userId)).get(userId) ?? NO_ACTIVITY;
}

export async function readSeasonPass(member: SeasonPassMember, now: Date = new Date()): Promise<SeasonPassScreen> {
  if (!isSeasonPassEnabled()) return { state: "disabled" };
  const { userId, communityId } = member;
  if (!(await isMemberOfCommunity(userId, communityId))) return { state: "not_member" };
  const season = getTowerSchoolSeason(now);
  const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
  const [activity, claims] = await Promise.all([
    memberActivity(member, season),
    scopedDb.seasonPassClaim.findMany({ where: { communityId, userId, seasonStartAt: season.startAt }, select: { tier: true } }),
  ]);
  const points = seasonPassPoints(activity);
  const perTier = pointsPerTier(season);
  return {
    state: "ok",
    season: { name: season.name, startAt: season.startAt, endAt: season.endAt, daysLeft: getTowerSeasonProgress(now).daysLeft, ...themeOf(season.name) },
    points,
    tier: reachedTier(points, perTier),
    activity,
    tiers: seasonPassTiers(points, perTier, new Set(claims.map(({ tier }) => tier)), isTcgEnabled(), openSeasonPassRewards(season)),
  };
}

export type GrantTierStatus = "claimed" | "already_claimed" | "not_member";

/**
 * Donne la récompense d'un palier, une seule fois (clé unique de `SeasonPassClaim`). L'appelant a vérifié les points.
 *
 * Boosters, fragments et cosmétiques : dans la transaction du registre. XP : `awardXp` a sa propre transaction, elle passe donc AVANT, avec sa propre clé
 * unique ; une coupure entre les deux se rattrape au passage suivant, sans double gain.
 *
 * `reward` : ce qui a été versé. Pour l'XP, le montant du registre, bonus compris (Booster, carte), pas celui du palier.
 */
export async function grantTier(
  { userId, communityId }: SeasonPassMember, season: Pick<TowerSchoolSeason, "startAt">, tier: number, reward: GrantableReward,
  { automatic, now }: { automatic: boolean; now: Date },
): Promise<{ status: GrantTierStatus; reward: GrantableReward }> {
  // La communauté est dans la clé : `awardXp` refuse un gain déjà présent sous la même clé dans la communauté par défaut.
  const sourceId = `season-pass:${communityId}:${season.startAt.toISOString()}:${tier}`;
  if (reward.kind === "XP") {
    await awardXp(userId, communityId, "SEASON_PASS", sourceId, reward.amount, { applyStreak: false, announceOnDiscord: !automatic });
  }
  return prisma.$transaction(async (tx) => {
    if (!(await lockCommunityProgress(tx, communityId, userId))) return { status: "not_member", reward };
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const gain = reward.kind === "XP"
      ? await scopedDb.xpEvent.findFirst({ where: { communityId, userId, reason: "SEASON_PASS", sourceId }, select: { amount: true } })
      : null;
    if (reward.kind === "XP" && !gain) return { status: "not_member", reward };
    const { count } = await scopedDb.seasonPassClaim.createMany({
      data: [{
        communityId, userId, seasonStartAt: season.startAt, tier, kind: reward.kind, amount: reward.kind === "COSMETIC" ? 1 : reward.amount,
        rarity: reward.kind === "FRAGMENTS" ? reward.rarity : null, automatic,
      }],
      skipDuplicates: true,
    });
    if (count === 0) return { status: "already_claimed", reward };
    if (reward.kind === "BOOSTER") await creditBoosterInTx(tx, communityId, userId, "SEASON_PASS", sourceId, now);
    if (reward.kind === "FRAGMENTS") await addFragments(tx, communityId, userId, reward.rarity, reward.amount);
    // Même droit que les objets gagnés ailleurs ; une ligne déjà là (révoquée comprise) n'est jamais réécrite.
    if (reward.kind === "COSMETIC") await scopedDb.profileEntitlement.createMany({
      data: [{ communityId, userId, key: reward.itemId, source: "EARNED", reason: `pass de saison, palier ${tier}`, startsAt: now }], skipDuplicates: true,
    });
    return { status: "claimed", reward: gain ? { kind: "XP", amount: gain.amount } : reward };
  }, { timeout: 15_000, maxWait: 10_000 });
}

export type ClaimTierResult =
  | { status: "claimed"; reward: GrantableReward }
  /** `locked` : pas assez de points. `blocked` : cosmétique pas encore choisi, personnalisation éteinte, ou jeu de cartes fermé. */
  | { status: "disabled" | "invalid" | "locked" | "blocked" | "already_claimed" | "not_member" };

/** Récupère un palier de la saison EN COURS. Une saison finie est distribuée par `settleSeasonPasses`. */
export async function claimSeasonPassTier(member: SeasonPassMember, tier: number, now: Date = new Date()): Promise<ClaimTierResult> {
  if (!isSeasonPassEnabled()) return { status: "disabled" };
  const season = getTowerSchoolSeason(now);
  const reward = rewardOfTier(tier, openSeasonPassRewards(season));
  if (!reward) return { status: "invalid" };
  if (!isGrantable(reward, isTcgEnabled())) return { status: "blocked" };
  if (!(await isMemberOfCommunity(member.userId, member.communityId))) return { status: "not_member" };
  if (tier > reachedTier(seasonPassPoints(await memberActivity(member, season)), pointsPerTier(season))) return { status: "locked" };
  const { status, reward: paid } = await grantTier(member, season, tier, reward, { automatic: false, now });
  return status === "claimed" ? { status, reward: paid } : { status };
}

/** Récupère d'un coup tous les paliers atteints et disponibles de la saison en cours. Rend ce qui vient d'être donné. */
export async function claimReachedSeasonPassTiers(member: SeasonPassMember, now: Date = new Date()): Promise<GrantableReward[]> {
  const screen = await readSeasonPass(member, now);
  if (screen.state !== "ok") return [];
  const granted: GrantableReward[] = [];
  for (const { tier, reward, state } of screen.tiers) {
    if (state !== "CLAIMABLE" || !isGrantable(reward, isTcgEnabled())) continue;
    const { status, reward: paid } = await grantTier(member, screen.season, tier, reward, { automatic: false, now });
    if (status === "not_member") break;
    if (status === "claimed") granted.push(paid);
  }
  return granted;
}
