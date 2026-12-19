import { z } from "zod";
import { logger } from "@/lib/logger";
import { scopedPrisma } from "@/lib/community-scoped-client";
import { createNotificationEvent, enqueueDelivery } from "@/lib/notification-delivery";
import type { DeliveryResolver, TerminalDiscordFailureInput } from "@/lib/notification-executor";
import type { DiscordActionRow } from "@/lib/discord-rest";
import { plural } from "@/lib/plural";

/**
 * MP d'invitation à une équipe (`/equipe inviter`) : événement ADMIN / `TEAM_INVITE`, genre PERSONAL_DM
 * (`notification-kinds.ts`), UNE livraison MP vers la personne invitée, avec les boutons « Accepter » / « Refuser »
 * (`gn:equipe:acc:<id>` / `gn:equipe:ref:<id>`). Aucun appel Discord direct : file de notifications, plafond de MP reçus par
 * destinataire (`assertDmQuota`, appliqué par `enqueueDelivery`) et executor.
 *
 * Le résolveur revérifie à la livraison que l'invitation est toujours en attente et non expirée, que la personne est toujours membre
 * actif, qu'elle n'a pas coupé les MP et que l'équipe existe encore. Aucune mention (`allowedMentions` vide) : les noms sont nettoyés.
 *
 * MP fermé ou bloqué (`discord:dm_unavailable`, échec terminal) : l'invitation passe à UNDELIVERED et l'inviteur reçoit UN MP
 * (`kind: "undelivered"`) qui le dit. Ces MP comptent dans le plafond de MP reçus de l'inviteur (20 par jour) : au-delà, le
 * statut UNDELIVERED reste visible dans `/equipe infos`.
 */
export const TEAM_INVITE_EVENT = "TEAM_INVITE";

const payloadSchema = z.object({ kind: z.enum(["invite", "undelivered"]), teamId: z.string().min(1) });
export type TeamInviteNoticeKind = z.infer<typeof payloadSchema>["kind"];

export const TEAM_INVITE_ACCEPT_PREFIX = "gn:equipe:acc:";
export const TEAM_INVITE_DECLINE_PREFIX = "gn:equipe:ref:";

const slotFor = (recipientId: string, invitationId: string, kind: TeamInviteNoticeKind, stamp: number) =>
  `account:${recipientId}:TEAM_INVITE:${invitationId}:${kind}:${stamp}`;

/** Les MP d'invitation exigent l'executor ET le jeton du bot : sinon l'invitation n'est pas créée (jamais une invitation fantôme). */
export function teamInviteDeliveryAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NOTIFICATION_EXECUTOR_ENABLED === "true" && Boolean(env.DISCORD_BOT_TOKEN?.trim());
}

/** Nom d'affichage sans mention, mise en forme ni retour à la ligne. */
const plain = (value: string) => value.replace(/[@#`*_~|<>\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 60) || "quelqu’un";

export function teamInviteComponents(invitationId: string): DiscordActionRow[] {
  return [{ type: 1, components: [
    { type: 2, style: 3, label: "Accepter", custom_id: `${TEAM_INVITE_ACCEPT_PREFIX}${invitationId}` },
    { type: 2, style: 2, label: "Refuser", custom_id: `${TEAM_INVITE_DECLINE_PREFIX}${invitationId}` },
  ] }];
}

export function parseTeamInviteComponent(customId: string): { kind: "accept" | "decline"; invitationId: string } | null {
  const match = /^gn:equipe:(acc|ref):([a-zA-Z0-9_-]{1,64})$/.exec(customId);
  return match ? { kind: match[1] === "acc" ? "accept" : "decline", invitationId: match[2] } : null;
}

/** Idempotent : événement unique par (invitation, nature, date d'envoi) ; réinviter après refus ou expiration produit un nouveau MP. */
export async function enqueueTeamInvitationNotice(input: {
  communityId: string; teamId: string; invitationId: string; invitedAt: Date; inviteeId: string;
}): Promise<"queued" | "error"> {
  try {
    const stamp = input.invitedAt.getTime();
    const event = await createNotificationEvent({
      communityId: input.communityId, category: "ADMIN", eventType: TEAM_INVITE_EVENT,
      sourceId: input.invitationId, occurrence: `invite:${stamp}`, payload: { kind: "invite", teamId: input.teamId },
    });
    await enqueueDelivery({
      eventId: event.id, channel: "DISCORD_DM", transport: "BOT", operation: "SEND",
      recipientKey: `user:${input.inviteeId}`, targetSlot: slotFor(input.inviteeId, input.invitationId, "invite", stamp),
    });
    return "queued";
  } catch (error) {
    logger.warn("team-invitations", "MP d'invitation non enfilé.", { errorType: error instanceof Error ? error.name : "unknown" });
    return "error";
  }
}

export const teamInvitationResolver: DeliveryResolver = {
  async resolve({ event, delivery, now }) {
    if (event.category !== "ADMIN" || event.eventType !== TEAM_INVITE_EVENT || !event.communityId) return { eligible: false, reason: "unresolvable" };
    const payload = payloadSchema.safeParse(event.payload);
    if (!payload.success) return { eligible: false, reason: "unresolvable" };
    const recipientId = delivery.recipientKey.startsWith("user:") ? delivery.recipientKey.slice(5) : "";
    if (delivery.operation !== "SEND" || delivery.channel !== "DISCORD_DM" || delivery.transport !== "BOT" || !recipientId) return { eligible: false, reason: "unresolvable" };
    if (!process.env.DISCORD_BOT_TOKEN?.trim()) return { eligible: false, reason: "configuration_unavailable" };
    const communityId = event.communityId;
    const scopedDb = scopedPrisma({ communityIds: [communityId], includesDefault: false });
    const invitation = await scopedDb.communityTeamInvitation.findFirst({
      where: { id: event.sourceId, communityId, teamId: payload.data.teamId },
      select: {
        status: true, invitedAt: true, expiresAt: true, inviteeId: true, invitedById: true,
        team: { select: { name: true, _count: { select: { members: true } } } },
        invitee: { select: { discordId: true, discordName: true, silenceReminders: true, memberships: { where: { communityId, status: "ACTIVE", community: { status: "ACTIVE" } }, select: { id: true }, take: 1 } } },
        invitedBy: { select: { discordId: true, discordName: true, memberships: { where: { communityId, status: "ACTIVE", community: { status: "ACTIVE" } }, select: { id: true }, take: 1 } } },
      },
    });
    if (!invitation) return { eligible: false, reason: "expired" };
    const stamp = invitation.invitedAt.getTime();
    const kind = payload.data.kind;
    if (delivery.targetSlot !== slotFor(recipientId, event.sourceId, kind, stamp)) return { eligible: false, reason: "expired" };

    if (kind === "undelivered") {
      if (recipientId !== invitation.invitedById || invitation.status !== "UNDELIVERED" || !invitation.invitedBy.memberships.length) return { eligible: false, reason: "expired" };
      return {
        eligible: true,
        action: {
          kind: "send_direct_message", userId: invitation.invitedBy.discordId,
          message: {
            content: `Ton invitation à rejoindre la famille **${plain(invitation.team.name)}** n’a pas pu être remise à ${plain(invitation.invitee.discordName)} : ses messages privés sont fermés ou bloqués pour ce bot. Demande-lui de les ouvrir (paramètres de confidentialité du serveur), puis relance \`/famille inviter\`.`,
            allowedMentions: { parse: [] },
          },
        },
      };
    }

    if (recipientId !== invitation.inviteeId || invitation.status !== "PENDING" || invitation.expiresAt <= now) return { eligible: false, reason: "expired" };
    if (!invitation.invitee.memberships.length || invitation.invitee.silenceReminders || invitation.team._count.members === 0) return { eligible: false, reason: "expired" };
    const unix = Math.floor(invitation.expiresAt.getTime() / 1000);
    return {
      eligible: true,
      action: {
        kind: "send_direct_message", userId: invitation.invitee.discordId,
        message: {
          content: `${plain(invitation.invitedBy.discordName)} t’invite à rejoindre la famille **${plain(invitation.team.name)}** (${invitation.team._count.members} ${plural(invitation.team._count.members, "membre")}). Tu auras accès à son salon privé. L’invitation expire <t:${unix}:R>.`,
          components: teamInviteComponents(event.sourceId),
          allowedMentions: { parse: [] },
        },
      },
    };
  },
};

/** MP d'invitation refusé par Discord (MP fermés/bloqués) : l'invitation passe à UNDELIVERED et l'inviteur est prévenu. */
export async function handleTeamInvitationTerminalFailure(input: TerminalDiscordFailureInput): Promise<void> {
  const { delivery, event, errorClass, db } = input;
  if (event.eventType !== TEAM_INVITE_EVENT || !event.communityId || delivery.channel !== "DISCORD_DM" || delivery.operation !== "SEND") return;
  if (errorClass !== "discord:dm_unavailable") return;
  const payload = payloadSchema.safeParse(event.payload);
  if (!payload.success || payload.data.kind !== "invite") return;
  const stamp = Number(delivery.targetSlot.split(":").at(-1));
  if (!Number.isFinite(stamp)) return;
  const scopedDb = scopedPrisma({ communityIds: [event.communityId], includesDefault: false });
  const marked = await scopedDb.communityTeamInvitation.updateMany({
    where: { id: event.sourceId, status: "PENDING", invitedAt: new Date(stamp) }, data: { status: "UNDELIVERED" },
  });
  if (!marked.count) return;
  const invitation = await scopedDb.communityTeamInvitation.findFirst({ where: { id: event.sourceId }, select: { invitedById: true } });
  if (!invitation) return;
  const notice = await createNotificationEvent({
    communityId: event.communityId, category: "ADMIN", eventType: TEAM_INVITE_EVENT,
    sourceId: event.sourceId, occurrence: `undelivered:${stamp}`, payload: { kind: "undelivered", teamId: payload.data.teamId },
  }, db);
  await enqueueDelivery({
    eventId: notice.id, channel: "DISCORD_DM", transport: "BOT", operation: "SEND",
    recipientKey: `user:${invitation.invitedById}`, targetSlot: slotFor(invitation.invitedById, event.sourceId, "undelivered", stamp),
  }, db);
}
