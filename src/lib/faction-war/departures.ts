import type { Prisma } from "@prisma/client";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { isFactionWarEnabled } from "./config";

/**
 * À appeler dans la transaction d'un départ ou d'une dissolution, AVANT la suppression des lignes de membres : garde qui était dans la famille et depuis
 * quand, pour que ses points y restent. Sans `userId` : tous les membres. Guerre éteinte : aucune lecture ni écriture.
 */
export async function recordFactionDepartures(tx: Prisma.TransactionClient, where: { communityId: string; teamId: string; userId?: string }): Promise<void> {
  if (!isFactionWarEnabled()) return;
  const scopedDb = scopedTransactionPrisma(tx, { communityIds: [where.communityId], includesDefault: false });
  const members = await scopedDb.communityTeamMember.findMany({ where, select: { userId: true, joinedAt: true } });
  const leftAt = new Date();
  await scopedDb.factionWarDeparture.createMany({
    data: members.map(({ userId, joinedAt }) => ({ communityId: where.communityId, teamId: where.teamId, userId, joinedAt, leftAt })),
  });
}
