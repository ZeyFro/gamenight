import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";
import { lockCommunityProgress } from "@/lib/member-stats";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { isProfileCustomizationEnabled, profileShopPrice } from "@/lib/profile-cosmetics";

// Défaut Prisma : 5 s, puis erreur 500 à l'expiration ; même marge que les autres transactions interactives.
const SHOP_TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

// Le délai de transaction de Prisma n'interrompt pas une requête en attente de verrou : sans limite, un verrou tenu par une autre
// session (maintenance, script de recalage) ferait attendre l'achat aussi longtemps que le verrou. PostgreSQL l'annule ici
// (« canceling statement due to lock timeout »), avant les 15 s de la transaction ; rien n'est écrit.
const SHOP_LOCK_TIMEOUT_MS = 8_000;
async function limitLockWait(tx: Prisma.TransactionClient) {
  // `set_config(..., true)` remplace `SET LOCAL` avec une valeur paramétrée : plus aucun SQL brut
  // concaténé dans l'application (garde `src/lib/sql-safety.test.ts`, docs/SECURITE.md § S09).
  await tx.$executeRaw`SELECT set_config('lock_timeout', ${String(SHOP_LOCK_TIMEOUT_MS)}, true)`;
}

/** Erreur PostgreSQL « lock_not_available » (55P03) : une autre session garde la ligne verrouillée au-delà du délai. */
export function isShopLockTimeout(error: unknown) {
  const e = error as { code?: string; meta?: { code?: string }; message?: string } | null;
  return e?.meta?.code === "55P03" || e?.code === "55P03" || /lock timeout/i.test(String(e?.message ?? ""));
}

/** Transaction boutique : un délai de verrou dépassé devient le statut visible « busy » (rien n'est écrit), toute autre erreur remonte. */
async function shopTransaction<T>(run: (tx: Prisma.TransactionClient) => Promise<T>) {
  try {
    return await prisma.$transaction(run, SHOP_TX_OPTIONS);
  } catch (error) {
    if (isShopLockTimeout(error)) return "busy" as const;
    throw error;
  }
}

export const XP_SHOP_ITEMS = [
  { id: "title-strategist", kind: "TITLE", name: "Stratège", value: "Stratège", price: 250 },
  { id: "title-night-owl", kind: "TITLE", name: "Noctambule", value: "Noctambule", price: 350 },
  { id: "frame-nebula", kind: "FRAME", name: "Nébuleuse", value: "#b99aff", price: 300 },
  { id: "frame-solar", kind: "FRAME", name: "Solaire", value: "#d4ef80", price: 300 },
  { id: "color-mint", kind: "COLOR", name: "Menthe", value: "#34d399", price: 200 },
  { id: "color-coral", kind: "COLOR", name: "Corail", value: "#fb7185", price: 200 },
  { id: "color-ice", kind: "COLOR", name: "Glace", value: "#38bdf8", price: 250 },
] as const;

export type CosmeticKind = (typeof XP_SHOP_ITEMS)[number]["kind"];

export function getShopItem(itemId: string) {
  return XP_SHOP_ITEMS.find((item) => item.id === itemId) ?? null;
}

export async function getShopState(userId: string, communityId: string) {
  const db = await scopedPrismaForCommunityId(communityId);
  const [stats, owned] = await Promise.all([
    db.communityMemberStats.findUnique({ where: { communityId_userId: { communityId, userId } } }),
    db.communityMemberCosmetic.findMany({ where: { communityId, userId }, select: { itemId: true } }),
  ]);
  return {
    balance: stats?.xpBalance ?? 0,
    ownedIds: new Set(owned.map((item) => item.itemId)),
    equipped: {
      TITLE: stats?.equippedTitleId ?? null,
      FRAME: stats?.equippedFrameId ?? null,
      COLOR: stats?.equippedColorId ?? null,
    },
  };
}

export async function getEquippedShopItems(userId: string, communityId: string) {
  const db = await scopedPrismaForCommunityId(communityId);
  const stats = await db.communityMemberStats.findUnique({
    where: { communityId_userId: { communityId, userId } },
    select: { equippedTitleId: true, equippedFrameId: true, equippedColorId: true },
  });
  return {
    TITLE: cosmeticById(stats?.equippedTitleId),
    FRAME: cosmeticById(stats?.equippedFrameId),
    COLOR: cosmeticById(stats?.equippedColorId),
  };
}

export async function getEquippedShopItemsForViewer(userId: string) {
  const communityId = await writeCommunityIdForUser(userId);
  return communityId
    ? getEquippedShopItems(userId, communityId)
    : { TITLE: null, FRAME: null, COLOR: null };
}

/**
 * Élément achetable avec le solde XP : les 7 éléments historiques, plus ceux de la personnalisation du profil
 * (PROFILE_CUSTOMIZATION_ENABLED) marqués « boutique ». Les éléments gagnés ou exclusifs boosters ne sont
 * jamais achetables : `null`.
 */
export function getPurchasableItem(itemId: string): { id: string; price: number } | null {
  const legacy = getShopItem(itemId);
  if (legacy) return { id: legacy.id, price: legacy.price };
  const price = isProfileCustomizationEnabled() ? profileShopPrice(itemId) : null;
  return price === null ? null : { id: itemId, price };
}

/**
 * Débit du SOLDE dépensable (`xpBalance`, jamais `xpTotal` ni `xpLifetime`), pour une dépense hors boutique de cosmétiques (boosters TCG).
 * À appeler DANS une transaction qui a déjà verrouillé la ligne de stats du membre (`lockCommunityProgress` puis `FOR UPDATE`).
 * `null` si le solde ne couvre pas `amount` (rien n'est écrit) ; sinon le nouveau solde, avec la ligne de ledger `SHOP_BALANCE_PURCHASE`
 * (`sourceId` unique par dépense).
 */
export async function spendXpBalance(tx: Prisma.TransactionClient, communityId: string, userId: string, amount: number, sourceId: string): Promise<number | null> {
  const stats = await tx.communityMemberStats.findUniqueOrThrow({
    where: { communityId_userId: { communityId, userId } },
    select: { xpBalance: true },
  });
  if (amount <= 0 || stats.xpBalance < amount) return null;
  const updated = await tx.communityMemberStats.update({
    where: { communityId_userId: { communityId, userId } },
    data: { xpBalance: { decrement: amount } },
    select: { xpBalance: true },
  });
  await tx.xpEvent.create({ data: { communityId, userId, reason: "SHOP_BALANCE_PURCHASE", sourceId, amount: -amount } });
  return updated.xpBalance;
}

export async function buyShopItem(userId: string, communityId: string, itemId: string) {
  const item = getPurchasableItem(itemId);
  if (!item) return "invalid" as const;

  return shopTransaction(async (tx) => {
    await limitLockWait(tx);
    if (!(await lockCommunityProgress(tx, communityId, userId))) return "unavailable" as const;
    await tx.communityMemberStats.createMany({ data: [{ communityId, userId }], skipDuplicates: true });
    await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;

    const owned = await tx.communityMemberCosmetic.findUnique({
      where: { communityId_userId_itemId: { communityId, userId, itemId } },
    });
    if (owned) return "owned" as const;

    const stats = await tx.communityMemberStats.findUniqueOrThrow({
      where: { communityId_userId: { communityId, userId } },
      select: { xpBalance: true },
    });
    if (stats.xpBalance < item.price) return "insufficient" as const;

    await tx.communityMemberStats.update({
      where: { communityId_userId: { communityId, userId } },
      data: { xpBalance: { decrement: item.price } },
    });
    await tx.xpEvent.create({
      data: { communityId, userId, reason: "SHOP_BALANCE_PURCHASE", sourceId: itemId, amount: -item.price },
    });
    await tx.communityMemberCosmetic.create({ data: { communityId, userId, itemId } });
    return "purchased" as const;
  });
}

export async function equipShopItem(
  userId: string,
  communityId: string,
  kind: CosmeticKind,
  itemId: string | null
) {
  const item = itemId ? getShopItem(itemId) : null;
  if (itemId && (!item || item.kind !== kind)) return "invalid" as const;

  return shopTransaction(async (tx) => {
    await limitLockWait(tx);
    if (!(await lockCommunityProgress(tx, communityId, userId))) return "unavailable" as const;
    await tx.communityMemberStats.createMany({ data: [{ communityId, userId }], skipDuplicates: true });
    if (item) {
      const owned = await tx.communityMemberCosmetic.findUnique({
        where: { communityId_userId_itemId: { communityId, userId, itemId: item.id } },
      });
      if (!owned) return "not_owned" as const;
    }
    const field = kind === "TITLE" ? "equippedTitleId" : kind === "FRAME" ? "equippedFrameId" : "equippedColorId";
    await tx.communityMemberStats.update({
      where: { communityId_userId: { communityId, userId } },
      data: { [field]: item?.id ?? null },
    });
    return "equipped" as const;
  });
}

export function cosmeticById(itemId: string | null | undefined) {
  return itemId ? getShopItem(itemId) : null;
}
