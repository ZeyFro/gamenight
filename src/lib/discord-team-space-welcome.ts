import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { scopedPrisma } from "@/lib/community-scoped-client";
import { createNotificationEvent, enqueueDelivery } from "@/lib/notification-delivery";
import { teamSpaceQueueEnabled } from "@/lib/discord-team-space-queue";
import { teamSpacesEnabled } from "@/lib/discord-team-spaces";
import type { DeliveryResolver } from "@/lib/notification-executor";

/**
 * Message de bienvenue du bot dans le salon PRIVÉ d'une équipe, UNE SEULE FOIS, à la création du salon.
 *
 * Passe par la file de notifications (événement ADMIN / `TEAM_SPACE_WELCOME`, genre SYSTEM_ACTION dans
 * `notification-kinds.ts` : message du bot dans un salon visible des seuls membres et du bot, jamais un message public ni un MP).
 * Idempotent par construction : événement à occurrence fixe et créneau (`targetSlot`) fixe par équipe, donc un rejeu de la
 * création, de l'enfilement ou de la livraison ne produit jamais un second message. Aucune mention : ni `@everyone`, ni `@here`,
 * ni rôle, ni personne (`allowedMentions` vide, nom d'équipe nettoyé).
 */
export const TEAM_SPACE_WELCOME_EVENT = "TEAM_SPACE_WELCOME";

const slotFor = (guildId: string, teamId: string) => `${guildId}:ADMIN:${teamId}:team-space-welcome`;

export type TeamSpaceWelcomeEnqueueResult = "queued" | "disabled" | "unavailable" | "error";

export async function enqueueTeamSpaceWelcome(input: { communityId: string; teamId: string }): Promise<TeamSpaceWelcomeEnqueueResult> {
  if (!teamSpaceQueueEnabled()) return "disabled";
  try {
    const community = await prisma.community.findUnique({
      where: { id: input.communityId }, select: { status: true, communityTeamsEnabled: true, discordGuildId: true },
    });
    if (community?.status !== "ACTIVE" || !community.communityTeamsEnabled || !community.discordGuildId) return "unavailable";
    const event = await createNotificationEvent({
      communityId: input.communityId, category: "ADMIN", eventType: TEAM_SPACE_WELCOME_EVENT, sourceId: input.teamId, occurrence: "welcome",
    });
    await enqueueDelivery({
      eventId: event.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND",
      recipientKey: `team:${input.teamId}`, targetSlot: slotFor(community.discordGuildId, input.teamId),
    });
    return "queued";
  } catch (error) {
    logger.warn("discord-team-space", "Message de bienvenue d'équipe non enfilé.", { errorType: error instanceof Error ? error.name : "unknown" });
    return "error";
  }
}

/** Texte du message (pur, testé) : pistes `/equipe inviter`, `/soiree creer` et vocaux temporaires, sans aucune mention. */
export function teamWelcomeMessage(teamName: string): string {
  const name = teamName.replace(/[@#`*_~|<>\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "la famille";
  return [
    `Bienvenue dans la famille **${name}** ! 🎉`,
    "Ce salon est privé : seuls les membres de la famille et le bot le voient.",
    "• Invite tes amis avec `/famille inviter` (un membre à la fois, ils reçoivent un message privé avec Accepter / Refuser).",
    "• Planifie une partie avec `/soiree creer`.",
    "• Pour jouer à la voix, ouvre un vocal temporaire du serveur (TempVoice) : la famille n’a pas de salon vocal fixe.",
  ].join("\n");
}

export const teamSpaceWelcomeResolver: DeliveryResolver = {
  async resolve({ event, delivery }) {
    if (event.category !== "ADMIN" || event.eventType !== TEAM_SPACE_WELCOME_EVENT || !event.communityId) return { eligible: false, reason: "unresolvable" };
    if (!teamSpacesEnabled()) return { eligible: false, reason: "not_configured" };
    if (!process.env.DISCORD_BOT_TOKEN?.trim()) return { eligible: false, reason: "configuration_unavailable" };
    const community = await prisma.community.findUnique({
      where: { id: event.communityId }, select: { status: true, communityTeamsEnabled: true, discordGuildId: true },
    });
    if (community?.status !== "ACTIVE" || !community.communityTeamsEnabled || !community.discordGuildId) return { eligible: false, reason: "expired" };
    if (delivery.operation !== "SEND" || delivery.channel !== "DISCORD_CHANNEL" || delivery.transport !== "BOT" ||
      delivery.recipientKey !== `team:${event.sourceId}` || delivery.targetSlot !== slotFor(community.discordGuildId, event.sourceId)) {
      return { eligible: false, reason: "unresolvable" };
    }
    const scopedDb = scopedPrisma({ communityIds: [event.communityId], includesDefault: false });
    const space = await scopedDb.discordTeamSpace.findUnique({
      where: { teamId: event.sourceId }, select: { channelId: true, guildId: true, archived: true, deletedAt: true, team: { select: { name: true, _count: { select: { members: true } } } } },
    });
    // Salon supprimé, archivé, d'un autre serveur, ou équipe dissoute entre-temps : rien n'est envoyé.
    if (!space || space.deletedAt || space.archived || space.guildId !== community.discordGuildId || space.team._count.members === 0) return { eligible: false, reason: "expired" };
    return {
      eligible: true,
      action: {
        kind: "send_channel_message", channelId: space.channelId,
        message: { content: teamWelcomeMessage(space.team.name), allowedMentions: { parse: [] } },
      },
    };
  },
};
