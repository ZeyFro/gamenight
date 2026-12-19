import { prisma } from "@/lib/prisma";
import { scopedPrismaForCommunity } from "@/lib/community-scoped-client";
import { createNotifications } from "@/lib/notifications";
import { filterByActiveSessionInvite } from "@/lib/session-access";
import { formatDateTimeFr } from "@/lib/wallclock";

export const SESSION_CANCELLED_NOTIFICATION_TITLE = "❌ Soirée annulée";

/**
 * Cloche du site (notifications dans l'application) : une soirée ANNULÉE ajoute une notification « ❌ Soirée annulée » pour les
 * personnes qui avaient reçu la notification « Nouvelle soirée » (ou « Soirée validée ») de CETTE soirée.
 *
 * Choix : nouvelle ligne, pas de mise à jour de l'existante. Le modèle `Notification` n'a aucun mécanisme d'édition (commentaire
 * du modèle, `INSTANT_SESSION_INVITE`) ; une nouvelle ligne arrive non lue (la personne voit le changement) et garde l'historique.
 *
 * - Destinataires : ceux qui ont déjà une notification de cette soirée, dans la bonne communauté, ET qui sont encore invités ACTIFS
 *   (ou créateur) : un invité révoqué ou parti n'est jamais prévenu. Respecte la préférence « soirées » (`SESSION`, ou `ROULETTE`).
 * - Idempotent : qui a déjà sa notification « annulée » pour cette soirée n'en reçoit pas une seconde (double annulation, rejeu).
 * - Aucun MP Discord. Best-effort : ne lève jamais (comme `createNotifications`).
 */
export interface CancelledSessionFacts {
  id: string;
  date: Date;
  communityId: string | null;
  createdById: string;
  createdViaRoulette: boolean;
}

/** L'appelant fournit les faits de la soirée qu'il vient d'ANNULER (statut CANCELLED déjà validé) : aucun accès direct au modèle Session ici. */
export async function notifySessionCancelledInApp(session: CancelledSessionFacts): Promise<number> {
  const sessionId = session.id;
  const scopedDb = scopedPrismaForCommunity(session.communityId);
  const prior = await scopedDb.notification.findMany({
    where: { relatedSessionId: sessionId, type: { in: ["SESSION_CREATED", "SESSION_RESULT"] } },
    select: { userId: true, title: true },
  });
  const alreadyCancelled = new Set(prior.filter((row) => row.title === SESSION_CANCELLED_NOTIFICATION_TITLE).map((row) => row.userId));
  const candidateIds = [...new Set(prior.map((row) => row.userId))].filter((id) => !alreadyCancelled.has(id));
  if (candidateIds.length === 0) return 0;
  const users = await prisma.user.findMany({ where: { id: { in: candidateIds } }, select: { id: true } });
  const recipients = await filterByActiveSessionInvite(sessionId, session.createdById, users);
  if (recipients.length === 0) return 0;
  await createNotifications(recipients.map((user) => ({
    userId: user.id,
    communityId: session.communityId,
    type: "SESSION_RESULT" as const,
    title: SESSION_CANCELLED_NOTIFICATION_TITLE,
    message: formatDateTimeFr(session.date),
    relatedSessionId: session.id,
    personalCategory: session.createdViaRoulette ? ("ROULETTE" as const) : ("SESSION" as const),
  })));
  return recipients.length;
}
