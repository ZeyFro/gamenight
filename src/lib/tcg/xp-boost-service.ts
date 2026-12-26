import type { CardRarity, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { statsCommunityIdForSession } from "@/lib/community-stats";
import { lockCommunityProgress } from "@/lib/member-stats";
import { isTcgUsagesActive, XP_BOOST_DAILY_CAP } from "@/lib/tcg/config";
import { boosterDayKey } from "@/lib/tcg/booster-rules";
import { ENGAGED_REFUSAL, KEPT_COPIES, isExclusiveCard, spareCopies } from "@/lib/tcg/duplicate-rules";
import { engagedCopies } from "@/lib/tcg/trade-engagement";
import { XP_BOOST_REFUSAL, hasXpBoost, xpBoostFor } from "@/lib/tcg/xp-boost-rules";

/**
 * T06 PR 3 : consommer UN doublon pour un boost d'XP temporaire. Tout est SANS EFFET tant que `TCG_USAGES_ENABLED` (ET `TCG_ENABLED`) est éteint.
 * Backend seul : aucune page, aucune route. Le boost est appliqué dans `awardXp` (point unique d'attribution), au moment du gain.
 *
 * Concurrence : la transaction verrouille (`FOR UPDATE`) la ligne `CommunityMemberStats` du membre, comme les autres services TCG et
 * comme `awardXp` : les consommations d'un même membre sont sérialisées, donc deux consommations simultanées ne passent pas ensemble
 * (la seconde voit le boost actif et est refusée). Le décrément de l'inventaire est conditionnel (jamais sous `KEPT_COPIES`).
 */

const TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

const NOT_OPEN = "Les usages des cartes ne sont pas encore ouverts.";
const NOT_MEMBER = "Tu dois être membre actif de la communauté pour utiliser le jeu de cartes.";

type Tx = Prisma.TransactionClient;
type ScopedTx = ReturnType<typeof scopedTransactionPrisma>;

class Refusal extends Error {}

export type XpBoostResult<T> = ({ ok: true } & T) | { ok: false; error: string };

export interface ActiveXpBoost {
  percent: number;
  rarity: CardRarity;
  startsAt: Date;
  expiresAt: Date;
}

function scoped(tx: Tx, communityId: string): ScopedTx {
  return scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
}

/** Pourcentage du boost de carte ACTIF (`startsAt <= now < expiresAt`) ; 0 sinon. Lu par `awardXp` dans sa transaction, après vérification du flag. */
export async function activeCardXpPercent(scopedDb: ScopedTx, communityId: string, userId: string, now: Date): Promise<number> {
  const row = await scopedDb.cardXpBoost.findFirst({
    where: { communityId, userId, startsAt: { lte: now }, expiresAt: { gt: now } },
    orderBy: { percent: "desc" },
    select: { percent: true },
  });
  return row?.percent ?? 0;
}

/** Boost actif du membre dans la communauté, ou `null` (interrupteur éteint, aucun boost, expiré). Lecture seule. */
export async function getActiveXpBoost(userId: string, communityId: string | null, now: Date = new Date()): Promise<ActiveXpBoost | null> {
  if (!isTcgUsagesActive()) return null;
  const id = await statsCommunityIdForSession(communityId);
  return prisma.$transaction(async (tx) => {
    const scopedDb = scoped(tx, id);
    const row = await scopedDb.cardXpBoost.findFirst({
      where: { communityId: id, userId, startsAt: { lte: now }, expiresAt: { gt: now } },
      orderBy: { percent: "desc" },
      select: { percent: true, rarity: true, startsAt: true, expiresAt: true },
    });
    return row ? { ...row, rarity: row.rarity as CardRarity } : null;
  });
}

/**
 * Consomme UN doublon de `cardId` (jamais la dernière copie, jamais une carte exclusive) et active un boost d'XP selon sa rareté.
 * Refus : interrupteur éteint, non-membre, carte inconnue ou exclusive, aucun doublon, boost déjà actif (ni prolongation ni
 * empilement), 2 consommations déjà faites aujourd'hui (jour civil Europe/Paris). Atomique : carte retirée et boost créé, ou rien.
 */
export async function consumeCardForXpBoost(
  userId: string, communityId: string | null, cardId: string, now: Date = new Date(),
): Promise<XpBoostResult<{ rarity: CardRarity; percent: number; startsAt: Date; expiresAt: Date; copiesLeft: number }>> {
  if (!isTcgUsagesActive()) return { ok: false, error: NOT_OPEN };
  const id = await statsCommunityIdForSession(communityId);
  try {
    return await prisma.$transaction(async (tx) => {
      if (!(await lockCommunityProgress(tx, id, userId))) return { ok: false as const, error: NOT_MEMBER };
      const scopedDb = scoped(tx, id);
      await scopedDb.communityMemberStats.createMany({ data: [{ communityId: id, userId }], skipDuplicates: true });
      await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${id} AND "userId" = ${userId} FOR UPDATE`;

      const card = await tx.card.findUnique({ where: { id: cardId }, select: { rarity: true, metadata: true } });
      if (!card) return { ok: false as const, error: "Cette carte n'existe pas." };
      if (isExclusiveCard(card.metadata)) return { ok: false as const, error: "Une carte exclusive ne peut pas être consommée." };

      if (!hasXpBoost(card.rarity)) return { ok: false as const, error: XP_BOOST_REFUSAL };

      const active = await scopedDb.cardXpBoost.findFirst({ where: { communityId: id, userId, expiresAt: { gt: now } }, select: { id: true } });
      if (active) return { ok: false as const, error: "Un boost d'XP est déjà actif : attends sa fin pour en activer un autre (ni prolongation, ni cumul)." };

      const dayKey = boosterDayKey(now);
      const today = await scopedDb.cardXpBoost.count({ where: { communityId: id, userId, dayKey } });
      if (today >= XP_BOOST_DAILY_CAP) return { ok: false as const, error: `Limite atteinte : ${XP_BOOST_DAILY_CAP} boosts d'XP par jour. Reviens demain.` };

      const owned = (await scopedDb.cardInventory.findUnique({ where: { communityId_userId_cardId: { communityId: id, userId, cardId } }, select: { quantity: true } }))?.quantity ?? 0;
      const engaged = await engagedCopies(tx, id, userId, cardId);
      if (spareCopies(owned, engaged) < 1 && spareCopies(owned) > 0) return { ok: false as const, error: ENGAGED_REFUSAL };
      if (spareCopies(owned) < 1) return { ok: false as const, error: "Tu n'as aucun doublon de cette carte : le dernier exemplaire est toujours conservé." };
      const removed = await scopedDb.cardInventory.updateMany({
        where: { communityId: id, userId, cardId, quantity: { gte: 1 + KEPT_COPIES + engaged } },
        data: { quantity: { decrement: 1 } },
      });
      if (removed.count !== 1) throw new Refusal("Tes cartes ont changé entre-temps : réessaie.");

      const { percent, durationMs } = xpBoostFor(card.rarity);
      const expiresAt = new Date(now.getTime() + durationMs);
      await scopedDb.cardXpBoost.create({
        data: {
          communityId: id, userId, cardId, rarity: card.rarity, percent, startsAt: now, expiresAt, dayKey,
          consumptionKey: `${id}:${userId}:${dayKey}:${today + 1}`,
        },
      });
      return { ok: true as const, rarity: card.rarity, percent, startsAt: now, expiresAt, copiesLeft: owned - 1 };
    }, TX_OPTIONS);
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, error: error.message };
    throw error;
  }
}
