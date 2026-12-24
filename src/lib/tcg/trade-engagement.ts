import type { Prisma } from "@prisma/client";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { friendPairKey } from "@/lib/friends-rules";
import { prisma } from "@/lib/prisma";
import { profileVisibilityWhere } from "@/lib/profile-visibility";
import { isCardTradesActive } from "@/lib/tcg/config";

/**
 * Ce que les offres d'échange en attente imposent au reste : les doublons qu'elles ENGAGENT (recyclage, boost, autre échange) et leur
 * annulation quand la relation prend fin. Module sans dépendance vers les autres services de cartes, pour être lu par tous.
 */

type Tx = Prisma.TransactionClient;

/** En attente et non expirée. */
export function openOffer(now: Date) {
  return { status: "PENDING", expiresAt: { gt: now } } as const;
}

/** Doublons de `cardId` promis par `userId` dans ses offres en attente. Échanges éteints : 0, aucune requête. */
export async function engagedCopies(tx: Tx, communityId: string, userId: string, cardId: string): Promise<number> {
  if (!isCardTradesActive()) return 0;
  const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
  return scopedDb.cardTrade.count({ where: { communityId, initiatorId: userId, offeredCardId: cardId, ...openOffer(new Date()) } });
}

/** Même compte pour plusieurs membres : membre → carte → doublons promis. */
export async function engagedByCard(communityId: string, userIds: string[], db: Tx = prisma): Promise<Map<string, Map<string, number>>> {
  const engaged = new Map<string, Map<string, number>>();
  if (!isCardTradesActive()) return engaged;
  const scopedDb = scopedTransactionPrisma(db, { communityIds: [communityId], includesDefault: false });
  const rows = await scopedDb.cardTrade.findMany({
    where: { communityId, initiatorId: { in: userIds }, ...openOffer(new Date()) }, select: { initiatorId: true, offeredCardId: true },
  });
  for (const { initiatorId, offeredCardId } of rows) {
    const cards = engaged.get(initiatorId) ?? new Map<string, number>();
    engaged.set(initiatorId, cards.set(offeredCardId, (cards.get(offeredCardId) ?? 0) + 1));
  }
  return engaged;
}

/**
 * Ce qui empêche `userId` (la personne qui agit) et `otherId` d'échanger, `null` si rien. Verrouille la ligne d'amitié (`FOR SHARE`) jusqu'à la fin de la
 * transaction : une rupture ou un blocage simultané attend, puis voit l'offre et l'annule. Le blocage et le profil
 * masqué de l'autre ont la même phrase que l'absence d'amitié, pour ne pas être révélés.
 */
export async function tradeBlocker(tx: Tx, userId: string, otherId: string): Promise<string | null> {
  const refusal = "Cet échange n'est pas possible avec ce joueur. Les échanges se font entre amis seulement.";
  const rows = await tx.$queryRaw<{ status: string }[]>`SELECT "status"::text AS "status" FROM "Friendship" WHERE "pairKey" = ${friendPairKey(userId, otherId)} FOR SHARE`;
  if (rows[0]?.status !== "ACCEPTED") return refusal;
  const blocks = await tx.userBlock.count({ where: { OR: [{ blockerId: userId, blockedId: otherId }, { blockerId: otherId, blockedId: userId }] } });
  const visible = await tx.user.findMany({ where: { id: { in: [userId, otherId] }, ...profileVisibilityWhere() }, select: { id: true } });
  if (blocks > 0 || !visible.some((user) => user.id === otherId)) return refusal;
  return visible.length === 2 ? null : "Ton profil est masqué : rends-le visible pour échanger des cartes.";
}

/** Annule les offres en attente entre deux personnes, dans les deux sens et dans tous leurs serveurs (l'amitié et le blocage sont globaux). */
export async function cancelPendingTrades(tx: Tx, userId: string, otherId: string): Promise<void> {
  const scopedDb = scopedTransactionPrisma(tx, null);
  await scopedDb.cardTrade.updateMany({
    where: { status: "PENDING", OR: [{ initiatorId: userId, partnerId: otherId }, { initiatorId: otherId, partnerId: userId }] },
    data: { status: "CANCELLED", respondedAt: new Date() },
  });
}
