import type { CardRarity, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { statsCommunityIdForSession } from "@/lib/community-stats";
import { lockCommunityProgress } from "@/lib/member-stats";
import { isTcgEnabled } from "@/lib/tcg/config";
import { checkRecycle, craftCost, recyclableCopies } from "@/lib/tcg/fragment-rules";
import type { BoosterResult } from "@/lib/tcg/booster-service";

/**
 * T05 : recyclage des doublons en fragments et fabrication d'une carte précise. Tout est SANS EFFET tant que `TCG_ENABLED` est éteint.
 * Mêmes conventions que `booster-service` : opérations d'un membre sérialisées par le verrou de sa ligne `CommunityMemberStats`
 * (le même que l'achat et l'ouverture de boosters), client scopé, décrément conditionnel (jamais de quantité ou de solde négatif,
 * même en cas de double clic), tout ou rien dans une transaction.
 */

const TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };
const NOT_OPEN = "Le jeu de cartes n'est pas encore ouvert.";
const NOT_MEMBER = "Tu dois être membre actif de la communauté pour utiliser le jeu de cartes.";
const UNKNOWN_CARD = "Carte introuvable.";

type Tx = Prisma.TransactionClient;

function scoped(tx: Tx, communityId: string) {
  return scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
}

async function lockMember(tx: Tx, communityId: string, userId: string): Promise<boolean> {
  if (!(await lockCommunityProgress(tx, communityId, userId))) return false;
  const scopedDb = scoped(tx, communityId);
  await scopedDb.communityMemberStats.createMany({ data: [{ communityId, userId }], skipDuplicates: true });
  await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;
  return true;
}

export interface FragmentState {
  enabled: boolean;
  fragments: Partial<Record<CardRarity, number>>;
}

export async function getFragmentState(userId: string, communityId: string | null): Promise<FragmentState> {
  if (!isTcgEnabled()) return { enabled: false, fragments: {} };
  const id = await statsCommunityIdForSession(communityId);
  const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [id], includesDefault: false });
  const rows = await scopedDb.fragmentBalance.findMany({ where: { communityId: id, userId } });
  const fragments: Partial<Record<CardRarity, number>> = {};
  for (const row of rows) fragments[row.rarity] = row.amount;
  return { enabled: true, fragments };
}

/**
 * Recycle `count` copies (1 par défaut, "ALL" = tous les doublons) d'une carte : jamais la dernière. Le décrément est conditionnel (`quantity >= count + 1`),
 * donc deux recyclages simultanés ne peuvent pas descendre sous une copie.
 */
export async function recycleDuplicates(
  userId: string, communityId: string | null, cardId: string, count: number | "ALL" = 1,
): Promise<BoosterResult<{ recycled: number; fragments: number; rarity: CardRarity; remaining: number }>> {
  if (!isTcgEnabled()) return { ok: false, error: NOT_OPEN };
  const id = await statsCommunityIdForSession(communityId);
  return prisma.$transaction(async (tx) => {
    if (!(await lockMember(tx, id, userId))) return { ok: false as const, error: NOT_MEMBER };
    const scopedDb = scoped(tx, id);
    const card = await tx.card.findUnique({ where: { id: cardId }, select: { rarity: true } });
    if (!card) return { ok: false as const, error: UNKNOWN_CARD };
    const row = await scopedDb.cardInventory.findUnique({ where: { communityId_userId_cardId: { communityId: id, userId, cardId } } });
    const owned = row?.quantity ?? 0;
    // "ALL" : tous les doublons, calculés sous le verrou (jamais la dernière copie).
    const copies = count === "ALL" ? recyclableCopies(owned) : count;
    const check = checkRecycle(card.rarity, owned, copies);
    if (!check.ok) return { ok: false as const, error: count === "ALL" && copies < 1 ? "Tu n'as aucun doublon à recycler pour cette carte." : check.error };
    const debited = await scopedDb.cardInventory.updateMany({
      where: { communityId: id, userId, cardId, quantity: { gte: copies + 1 } },
      data: { quantity: { decrement: copies } },
    });
    if (debited.count === 0) return { ok: false as const, error: "Ta dernière copie ne peut pas être recyclée." };
    await scopedDb.fragmentBalance.createMany({ data: [{ communityId: id, userId, rarity: card.rarity }], skipDuplicates: true });
    await scopedDb.fragmentBalance.updateMany({ where: { communityId: id, userId, rarity: card.rarity }, data: { amount: { increment: check.fragments } } });
    const after = await scopedDb.cardInventory.findUniqueOrThrow({ where: { communityId_userId_cardId: { communityId: id, userId, cardId } } });
    return { ok: true as const, recycled: copies, fragments: check.fragments, rarity: card.rarity, remaining: after.quantity };
  }, TX_OPTIONS);
}

/**
 * Fabrique UNE carte précise (active, de rareté fabricable) contre des fragments de sa rareté. Débit conditionnel
 * (`amount >= coût`) : jamais de solde négatif, même si deux fabrications partent en même temps.
 */
export async function craftCard(
  userId: string, communityId: string | null, cardId: string,
): Promise<BoosterResult<{ cardId: string; rarity: CardRarity; cost: number; fragmentsLeft: number; quantity: number; isNew: boolean }>> {
  if (!isTcgEnabled()) return { ok: false, error: NOT_OPEN };
  const id = await statsCommunityIdForSession(communityId);
  return prisma.$transaction(async (tx) => {
    if (!(await lockMember(tx, id, userId))) return { ok: false as const, error: NOT_MEMBER };
    const scopedDb = scoped(tx, id);
    const card = await tx.card.findUnique({ where: { id: cardId }, select: { id: true, rarity: true, active: true } });
    if (!card || !card.active) return { ok: false as const, error: UNKNOWN_CARD };
    const cost = craftCost(card.rarity);
    if (cost === null) return { ok: false as const, error: "Cette rareté ne peut pas être fabriquée." };
    const debited = await scopedDb.fragmentBalance.updateMany({
      where: { communityId: id, userId, rarity: card.rarity, amount: { gte: cost } },
      data: { amount: { decrement: cost } },
    });
    if (debited.count === 0) {
      const balance = await scopedDb.fragmentBalance.findUnique({ where: { communityId_userId_rarity: { communityId: id, userId, rarity: card.rarity } } });
      return { ok: false as const, error: `Fragments insuffisants : cette carte coûte ${cost} fragments, tu en as ${balance?.amount ?? 0}.` };
    }
    const existing = await scopedDb.cardInventory.findUnique({ where: { communityId_userId_cardId: { communityId: id, userId, cardId } }, select: { quantity: true } });
    const inventory = await scopedDb.cardInventory.upsert({
      where: { communityId_userId_cardId: { communityId: id, userId, cardId } },
      create: { communityId: id, userId, cardId, quantity: 1 },
      update: { quantity: { increment: 1 } },
    });
    const left = await scopedDb.fragmentBalance.findUniqueOrThrow({ where: { communityId_userId_rarity: { communityId: id, userId, rarity: card.rarity } } });
    return { ok: true as const, cardId, rarity: card.rarity, cost, fragmentsLeft: left.amount, quantity: inventory.quantity, isNew: !existing || existing.quantity < 1 };
  }, TX_OPTIONS);
}
