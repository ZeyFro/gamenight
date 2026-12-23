import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import type { SessionMember } from "@/lib/session-member";

/**
 * Les services de recyclage et de boost répondent différemment à une carte inconnue, exclusive ou trop rare : appelés avec
 * l'identifiant d'une carte MANQUANTE, ils en diraient quelque chose. Les actions vérifient donc d'abord la possession.
 */

/** Refus UNIQUE pour une carte inconnue, retirée ou simplement non possédée : la réponse n'apprend rien sur le catalogue. */
export const NOT_OWNED_CARD = "Tu ne possèdes pas cette carte.";

export async function ownsCard({ userId, communityId }: SessionMember, cardId: string): Promise<boolean> {
  const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
  return (await scopedDb.cardInventory.count({
    where: { communityId, userId, cardId, quantity: { gt: 0 } },
  })) > 0;
}
