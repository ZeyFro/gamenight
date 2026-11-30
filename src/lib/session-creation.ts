import type { Prisma, Session } from "@prisma/client";
import { lockCreationMembers } from "@/lib/creation-intent";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { createInitialSessionInvites } from "@/lib/session-access";
import { enqueueSessionCreationDeliveries, enqueueSessionInviteSyncForNewInvites } from "@/lib/session-announce";
import { assertSessionTeamLinkInTransaction } from "@/lib/community-teams";
import { effectiveVisibility } from "@/lib/session-visibility";

export type VotingSessionInput = Pick<Session,
  "createdById" | "communityId" | "date" | "votingDeadline" |
  "customReminderMessage" | "reminderTimings" | "announceViaBot"
> & {
  notifiedUserIds: string[];
  /** Nom facultatif (B04), déjà normalisé par `parseSessionName`. */
  name?: string | null;
  recurrenceGroupId?: string | null;
  communityTeamId?: string | null;
  /** Défaut PRIVATE (comportement historique) ; ignoré tel quel si `SESSION_VISIBILITY_ENABLED` est éteint. */
  visibility?: "PRIVATE" | "PUBLIC" | "APPLICATION";
};

/** Création et intentions bot atomiques, sans appel réseau. La transaction
 * appartient à l'appelant : formulaire habituel ou choix final d'un sondage.
 * Le créateur conserve son accès propre ; seuls les invités sélectionnés
 * reçoivent une SessionInvite et une synchronisation du fil privé. */
export async function createVotingSessionInTransaction(
  tx: Prisma.TransactionClient,
  input: VotingSessionInput,
): Promise<Session> {
  const { communityTeamId, visibility, ...sessionInput } = input;
  await lockCreationMembers(tx, input.communityId, [input.createdById, ...input.notifiedUserIds]);
  if (communityTeamId) await assertSessionTeamLinkInTransaction(tx, input.createdById, communityTeamId, input.communityId);
  // La portée fournie ici vient des appartenances verrouillées ci-dessus,
  // jamais d'une simple préférence de serveur reçue du navigateur.
  const scopedDb = scopedTransactionPrisma(tx,
    { communityIds: input.communityId ? [input.communityId] : [], includesDefault: input.communityId === null });
  const created = await scopedDb.session.create({
    data: { ...sessionInput, communityTeamId: communityTeamId ?? null, visibility: effectiveVisibility(visibility) },
  });
  const invites = await createInitialSessionInvites(created, input.createdById, input.notifiedUserIds, tx);
  if (input.announceViaBot) {
    await enqueueSessionCreationDeliveries(created.id, tx, undefined, created.communityId);
    await enqueueSessionInviteSyncForNewInvites(created, invites.map(invite => invite.id), tx);
  }
  return created;
}
