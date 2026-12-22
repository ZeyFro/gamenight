import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import type { SessionMember } from "@/lib/session-member";
import { craftCard } from "@/lib/tcg/duplicate-service";

/**
 * Les services de recyclage, de fabrication et de boost répondent différemment à une carte inconnue, exclusive ou trop rare : appelés
 * avec l'identifiant d'une carte MANQUANTE, ils en diraient quelque chose. Les actions vérifient donc d'abord la possession.
 */

/** Refus UNIQUE pour une carte inconnue, retirée ou simplement non possédée : la réponse n'apprend rien sur le catalogue. */
export const NOT_OWNED_CARD = "Tu ne possèdes pas cette carte.";

export async function ownsCard({ userId, communityId }: SessionMember, cardId: string, options: { activeOnly?: boolean } = {}): Promise<boolean> {
  const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
  return (await scopedDb.cardInventory.count({
    where: { communityId, userId, cardId, quantity: { gt: 0 }, ...(options.activeOnly ? { card: { active: true } } : {}) },
  })) > 0;
}

/**
 * Fabrication ouverte aux écrans : seulement une carte DÉJÀ possédée. `craftCard` accepte toute carte active, mais ses refus (exclusive,
 * rareté, coût) décriraient une carte que l'album ne révèle pas. La possession ne peut pas disparaître entre les deux appels : la
 * dernière copie est toujours conservée.
 */
export async function craftOwnedCard(member: SessionMember, cardId: string): ReturnType<typeof craftCard> {
  if (!(await ownsCard(member, cardId, { activeOnly: true }))) return { ok: false, error: NOT_OWNED_CARD };
  return craftCard(member.userId, member.communityId, cardId);
}
