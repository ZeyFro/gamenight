import { Prisma, type XpReason } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { statsCommunityIdForSession } from "@/lib/community-stats";
import { getDefaultCommunityId } from "@/lib/default-community";
import { getMemberStats, lockCommunityProgress, ZERO_MEMBER_STATS, type CommunityProgress } from "@/lib/member-stats";
import { announceLevelUp } from "@/lib/discord-level-up";
import { VOTE_XP_CAP_PER_SESSION, computeAwardedAmount, countSessionVoteGains, didLevelUp, levelForXp, titleForLevel, xpWindowCap } from "@/lib/xp";
import { levelTierLabel } from "@/lib/level-tier-label";
import { createNotification } from "@/lib/notifications";
import { logger } from "@/lib/logger";
import { attemptDefaultRewardDelivery, persistRewardNotice, type RewardNotice } from "@/lib/reward-notifications";
import { absencePenaltyAmount } from "@/lib/session-attendance";
import { BOOSTER_XP_BONUS_PERCENT, boosterXpBonusEnabled } from "@/lib/boost-perks";
import { isTcgUsagesActive } from "@/lib/tcg/config";
import { activeCardXpPercent } from "@/lib/tcg/xp-boost-service";
import { applyXpPercent, cardBoostAppliesTo, effectiveXpPercent } from "@/lib/tcg/xp-boost-rules";

export function isUniqueConstraintViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

type ScopedTx = ReturnType<typeof scopedTransactionPrisma>;

/**
 * Plafond « gains VOTE par membre et par soirée » (audit 23/11/2026, constat 1.10). Le ledger n'a pas de lien direct avec la soirée :
 * on lit les gains `VOTE` du membre créés depuis la création de la soirée (un vote n'existe qu'après elle), puis on écarte ceux dont
 * la proposition appartient à une AUTRE soirée (`countSessionVoteGains`). Les propositions retirées restent comptées. Appelé sous le
 * verrou de la ligne de stats du membre : deux votes simultanés ne passent pas ensemble sous le plafond.
 */
async function sessionVoteCapReached(scopedDb: ScopedTx, communityId: string, userId: string, session: { id: string; createdAt: Date }): Promise<boolean> {
  const gains = await scopedDb.xpEvent.findMany({
    where: { communityId, userId, reason: "VOTE", createdAt: { gte: session.createdAt } }, select: { sourceId: true },
  });
  // Voie rapide : moins de gains que le plafond depuis la création de la soirée, quoi qu'ils soient.
  if (gains.length < VOTE_XP_CAP_PER_SESSION) return false;
  const sourceIds = gains.map((gain) => gain.sourceId);
  const elsewhere = await scopedDb.proposal.findMany({ where: { id: { in: sourceIds }, sessionId: { not: session.id } }, select: { id: true } });
  return countSessionVoteGains(sourceIds, new Set(elsewhere.map((proposal) => proposal.id))) >= VOTE_XP_CAP_PER_SESSION;
}

/**
 * Ledger, progression, solde et niveau atomiques ; l'incrément fournit le vrai solde précédent.
 * `voteSession` (motif `VOTE` seulement) : la soirée de la proposition votée, pour le plafond de gains par soirée.
 * `lifetimeDeduction` (motif `XP_BET_WON` seulement) : part du montant créditée qui REND une mise déjà débitée (la mise n'a
 * jamais été retirée de xpLifetime). xpTotal et xpBalance reçoivent le paiement complet ; xpLifetime seulement le gain net
 * (montant − déduction, jamais négatif), et le niveau se calcule sur ce xpLifetime effectivement crédité.
 * `announceOnDiscord: false` : pas de message Discord de montée de niveau (attribution en masse) ; la notification de l'app reste.
 * `notify: false` : pas de notification de l'app non plus (rattrapage) ; le niveau franchi reste tracé.
 */
export async function awardXp(
  userId: string, communityId: string | null, reason: XpReason,
  sourceId: string, baseAmount: number,
  { applyStreak = true, rewardNotice, voteSession, lifetimeDeduction = 0, announceOnDiscord = true, notify = true }: { applyStreak?: boolean; announceOnDiscord?: boolean; notify?: boolean; rewardNotice?: RewardNotice; voteSession?: { id: string; createdAt: Date }; lifetimeDeduction?: number } = {},
): Promise<{ leveledUp: boolean; awarded: boolean }> {
  const id = await statsCommunityIdForSession(communityId);
  const defaultId = await getDefaultCommunityId();
  try {
    const result = await prisma.$transaction(async (tx) => {
      if (!(await lockCommunityProgress(tx, id, userId))) return null;
      // Le backfill a gardé les gains historiques dans default. Un replay d'un
      // parent d'un autre serveur ne doit pas les créditer une deuxième fois.
      // STEAM_PLAY fait exception : sa clé (jour et heure, ou partie) vaut dans CHAQUE communauté, et le backfill ne le recrée jamais.
      if (id !== defaultId && reason !== "BADGE_UNLOCKED" && reason !== "STEAM_PLAY" && await tx.user.findFirst({
        where: { id: userId, xpEvents: { some: { communityId: defaultId, reason, sourceId } } }, select: { id: true },
      })) return null;
      // Ces gestes portent sur le compte global : live et backfill se sérialisent
      // sur User, puis vérifient le ledger toutes communautés dans la transaction.
      if (reason === "STEAM_LINK_FIRST" || reason === "AVAILABILITY_FIRST") {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
        if (await tx.user.findFirst({ where: { id: userId, xpEvents: { some: { reason, sourceId } } }, select: { id: true } })) return null;
      }
      const user = await tx.user.findUnique({ where: { id: userId }, select: { discordId: true } });
      if (!user) return null;
      const scopedDb = scopedTransactionPrisma(tx, { communityIds: [id], includesDefault: false });
      await scopedDb.communityMemberStats.createMany({ data: [{ communityId: id, userId }], skipDuplicates: true });
      const votedSession = reason === "VOTE" ? voteSession : undefined;
      const windowCap = xpWindowCap(reason);
      if (windowCap) {
        // Plafond anti-farm glissant, compté dans le ledger (création puis suppression en boucle ; soirées fantômes et tournois
        // à comptes complices). Le verrou de la ligne de stats sérialise les gains simultanés du même membre : sans lui, deux
        // appels pourraient lire « n-1 gains » et en inscrire chacun un.
        await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${id} AND "userId" = ${userId} FOR UPDATE`;
        const recentGains = await scopedDb.xpEvent.count({
          where: { communityId: id, userId, reason, createdAt: { gte: new Date(Date.now() - windowCap.windowMs) } },
        });
        if (recentGains >= windowCap.max) return null;
      } else if (votedSession) {
        // Même verrou : deux votes simultanés ne peuvent pas lire « 9 gains » et en inscrire chacun un.
        await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${id} AND "userId" = ${userId} FOR UPDATE`;
        if (await sessionVoteCapReached(scopedDb, id, userId, votedSession)) return null;
      }
      const stats = await scopedDb.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId: id, userId } } });
      const streakAmount = computeAwardedAmount(baseAmount, stats.streakCount, applyStreak);
      // B07 (décision du 30/11/2026) : +10 % pour un booster ACTIF dans cette communauté (BoosterSupport tenu par le cron
      // booster-sync), lu au moment du gain : rien de rétroactif, plus rien dès la fin du boost. Point UNIQUE d'attribution.
      const boosting = boosterXpBonusEnabled() && streakAmount > 0
        && (await scopedDb.boosterSupport.findFirst({ where: { communityId: id, userId, boosting: true }, select: { id: true } })) !== null;
      // T06 (boost d'XP par carte, derrière TCG_USAGES_ENABLED) : on applique le PLUS GRAND du pourcentage C089 et de celui de la carte,
      // jamais la somme ni le produit, plafond absolu +25 %. Lu au moment du gain (non rétroactif) ; XP_BET_WON exclu côté carte.
      // Interrupteur éteint : aucune lecture, résultat identique à C089 seul.
      const cardPercent = isTcgUsagesActive() && streakAmount > 0 && cardBoostAppliesTo(reason)
        ? await activeCardXpPercent(scopedDb, id, userId, new Date()) : 0;
      const amount = applyXpPercent(streakAmount, effectiveXpPercent(boosting ? BOOSTER_XP_BONUS_PERCENT : 0, cardPercent));
      let rewardCreditId: string | undefined;
      if (rewardNotice) {
        const created = await scopedDb.xpEvent.createMany({ data: [{ communityId: id, userId, reason, sourceId, amount }], skipDuplicates: true });
        const credit = await scopedDb.xpEvent.findUniqueOrThrow({ where: { communityId_userId_reason_sourceId: { communityId: id, userId, reason, sourceId } } });
        rewardCreditId = credit.id;
        // Sans intention liée au crédit, l'historique ne prouve pas si une annonce a déjà été envoyée.
        // Un crédit existant n'est jamais renotifié ; une intention existante peut encore être livrée.
        if (created.count === 0) return { leveledUp: false, beforeLevel: 0, afterLevel: 0,
          discordId: user.discordId, awarded: false, rewardCreditId };
        await persistRewardNotice(tx, credit, rewardNotice);
      } else {
        await scopedDb.xpEvent.create({ data: { communityId: id, userId, reason, sourceId, amount } });
      }
      // Remboursement de mise (pari gagné) : seul le gain net entre dans xpLifetime, la mise n'en ayant jamais été retirée.
      const lifetimeAmount = reason === "XP_BET_WON" ? Math.max(0, amount - Math.max(0, lifetimeDeduction)) : amount;
      const updated = await scopedDb.communityMemberStats.update({
        where: { communityId_userId: { communityId: id, userId } },
        data: { xpTotal: { increment: amount }, xpBalance: { increment: amount }, xpLifetime: { increment: lifetimeAmount } },
      });
      // E01 : niveau et grade reposent sur l'XP à vie (jamais remise à zéro) ; la remise à zéro de saison ne rejoue donc aucun level-up.
      const beforeLevel = levelForXp(updated.xpLifetime - lifetimeAmount);
      const afterLevel = levelForXp(updated.xpLifetime);
      const leveledUp = didLevelUp(updated.xpLifetime - lifetimeAmount, updated.xpLifetime);
      if (leveledUp) await scopedDb.levelUpEvent.create({ data: { communityId: id, userId, level: afterLevel } });
      return { leveledUp, beforeLevel, afterLevel, discordId: user.discordId, awarded: true, rewardCreditId };
    });
    if (!result) return { leveledUp: false, awarded: false };
    if (result.rewardCreditId) await attemptDefaultRewardDelivery(result.rewardCreditId);
    if (result.leveledUp) {
      try {
        if (announceOnDiscord) await announceLevelUp({ discordId: result.discordId }, result.beforeLevel, result.afterLevel, id);
      } catch (error) {
        logger.error("xp-actions", error, { userId, communityId: id, reason, sourceId, effect: "discord" });
      }
      if (notify) await createNotification({
        userId, communityId: id, type: "LEVEL_UP", title: "🎉 Niveau d’XP supérieur !",
        message: levelTierLabel(result.beforeLevel) + " → " + levelTierLabel(result.afterLevel) + " · " + titleForLevel(result.afterLevel),
      });
    }
    return { leveledUp: result.leveledUp, awarded: result.awarded };
  } catch (error) {
    if (isUniqueConstraintViolation(error)) return { leveledUp: false, awarded: false };
    throw error;
  }
}

/** Perte XP idempotente, plafonnée au solde et sans baisse sous zéro. */
export async function applySessionAbsencePenalty(
  userId: string,
  communityId: string | null,
  sessionId: string,
  configuredPenalty: number,
): Promise<boolean> {
  if (!Number.isInteger(configuredPenalty) || configuredPenalty <= 0) return false;
  const id = await statsCommunityIdForSession(communityId);
  try {
    return await prisma.$transaction(async (tx) => {
      if (!(await lockCommunityProgress(tx, id, userId))) return false;
      const scopedDb = scopedTransactionPrisma(tx, { communityIds: [id], includesDefault: false });
      await scopedDb.communityMemberStats.createMany({ data: [{ communityId: id, userId }], skipDuplicates: true });
      await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${id} AND "userId" = ${userId} FOR UPDATE`;
      const stats = await scopedDb.communityMemberStats.findUniqueOrThrow({
        where: { communityId_userId: { communityId: id, userId } },
        select: { xpTotal: true, xpBalance: true },
      });
      const amount = absencePenaltyAmount(configuredPenalty, stats.xpTotal);
      if (amount === 0) return false;
      await scopedDb.xpEvent.create({
        data: { communityId: id, userId, reason: "SESSION_ABSENCE", sourceId: sessionId, amount: -amount },
      });
      await scopedDb.communityMemberStats.update({
        where: { communityId_userId: { communityId: id, userId } },
        data: { xpTotal: { decrement: amount }, xpBalance: Math.max(0, stats.xpBalance - amount) },
      });
      return true;
    });
  } catch (error) {
    if (isUniqueConstraintViolation(error)) return false;
    throw error;
  }
}

const STREAK_MIN_GAP_MS = 12 * 60 * 60 * 1000;
const STREAK_BREAK_MS = 24 * 60 * 60 * 1000;

/**
 * Relit la ligne verrouillée : deux navigations concurrentes ne doublent pas le streak.
 * Voie rapide : un streak déjà enregistré il y a moins de 12 h (cas de presque toutes
 * les pages) ne change rien — une seule lecture, sans transaction ni verrou. Le
 * contrôle d'appartenance reste celui de `getMemberStats` (membre ACTIVE d'une
 * communauté ACTIVE) ; hors de cette voie, la transaction verrouillée relit tout.
 */
export async function touchStreak(userId: string, communityId: string): Promise<CommunityProgress & { touched: boolean }> {
  const known = await getMemberStats(userId, communityId);
  if (known.streakLastActiveAt && Date.now() - known.streakLastActiveAt.getTime() < STREAK_MIN_GAP_MS) {
    return { ...known, touched: false };
  }
  return prisma.$transaction(async (tx) => {
    if (!(await lockCommunityProgress(tx, communityId, userId))) return { ...ZERO_MEMBER_STATS, touched: false };
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    await scopedDb.communityMemberStats.createMany({ data: [{ communityId, userId }], skipDuplicates: true });
    await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;
    const stats = await scopedDb.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } });
    const now = new Date();
    const gap = stats.streakLastActiveAt ? now.getTime() - stats.streakLastActiveAt.getTime() : Infinity;
    if (gap < STREAK_MIN_GAP_MS) return { ...stats, touched: false };
    const streakCount = gap <= STREAK_BREAK_MS ? stats.streakCount + 1 : 1;
    const updated = await scopedDb.communityMemberStats.update({
      where: { communityId_userId: { communityId, userId } },
      data: { streakCount, streakLastActiveAt: now, bestStreakCount: Math.max(stats.bestStreakCount, streakCount) },
    });
    return { ...updated, touched: true };
  });
}
