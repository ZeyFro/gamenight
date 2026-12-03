import { getActiveScopedPrisma } from "@/lib/community-scoped-client";
import { isFriendsEnabled } from "@/lib/friends-rules";
import { inviteToSession } from "@/lib/session-access";
import { enqueueSessionInviteSync } from "@/lib/session-announce";
import { requestSessionSpaceMemberSyncForUser } from "@/lib/session-space-queue";
import { canManageSession, sessionVisibilityEnabled } from "@/lib/session-visibility";
import { wallClockNow } from "@/lib/wallclock";

/**
 * Invitation directe depuis `/potes` : inviter un joueur à une de MES soirées sans passer par sa fiche ni par une
 * amitié GameNight. L'autorisation est celle des invitations, inchangée : seul le créateur (ou le coorganisateur
 * quand `SESSION_VISIBILITY_ENABLED` est allumé) invite, et l'invité doit être membre ACTIF de la communauté de la
 * soirée. Un favori ou une amitié Discord ne donne donc JAMAIS accès à une soirée privée sans invitation explicite :
 * cette fonction ne fait que créer l'invitation, exactement comme l'écran `/sessions/[id]/invites`.
 */
export type QuickInviteResult = "invited" | "not_allowed" | "not_found" | "disabled";

export interface QuickInviteSession {
  id: string;
  name: string | null;
  date: Date;
}

/** Mes soirées à venir que je peux gérer (10 au plus) : le sélecteur d'invitation de `/potes`. */
export async function listQuickInviteSessions(userId: string, now: Date = wallClockNow()): Promise<QuickInviteSession[]> {
  if (!isFriendsEnabled()) return [];
  const scopedDb = await getActiveScopedPrisma(userId);
  // Le coorganisateur ne gère la soirée que si `SESSION_VISIBILITY_ENABLED` est allumé : le filtre doit être en base
  // AVANT `take`, sinon dix soirées coorganisées sans droit peuvent masquer les soirées du créateur.
  const coManage = sessionVisibilityEnabled();
  const rows = await scopedDb.session.findMany({
    where: {
      OR: coManage ? [{ createdById: userId }, { coOrganizerId: userId }] : [{ createdById: userId }],
      status: { in: ["VOTING", "SCHEDULED"] },
      date: { gt: now },
    },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    take: 10,
    select: { id: true, name: true, date: true, createdById: true, coOrganizerId: true },
  });
  return rows.map((row) => ({ id: row.id, name: row.name, date: row.date }));
}

export async function quickInvitePote(viewerId: string, sessionId: string, guestUserId: string): Promise<QuickInviteResult> {
  if (!isFriendsEnabled()) return "disabled";
  if (viewerId === guestUserId) return "not_allowed";
  const scopedDb = await getActiveScopedPrisma(viewerId);
  const session = await scopedDb.session.findFirst({
    where: { id: sessionId },
    select: { createdById: true, coOrganizerId: true, announceViaBot: true, communityId: true, status: true, date: true },
  });
  if (!session || !canManageSession(viewerId, session)) return "not_allowed";
  // Une soirée commencée, terminée ou annulée n'accepte plus d'invitation directe (même règle que l'écran d'invitation).
  if (!["VOTING", "SCHEDULED"].includes(session.status) || session.date.getTime() <= wallClockNow().getTime()) {
    return "not_allowed";
  }
  const invite = await inviteToSession(sessionId, viewerId, guestUserId);
  if (!invite) return "not_found";
  // Mêmes files que l'écran d'invitations : aucune notification Discord immédiate, aucun accès sans cette ligne.
  await requestSessionSpaceMemberSyncForUser({ sessionId, communityId: session.communityId, userId: guestUserId });
  if (session.announceViaBot) await enqueueSessionInviteSync(invite.id);
  return "invited";
}
