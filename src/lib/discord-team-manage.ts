import { scopedPrisma } from "@/lib/community-scoped-client";
import { checkSharedRateLimit } from "@/lib/shared-rate-limit";
import { createCommunityTeam, leaveCommunityTeam, dissolutionBlocker } from "@/lib/community-teams";
import { inviteToTeam, setTeamMemberTitle } from "@/lib/community-team-invitations";
import {
  TEAM_COMMAND_DEFAULT_DESCRIPTION,
  TEAM_COMMAND_DEFAULT_PLATFORM,
  TEAM_COMMAND_MAX_MEMBERS,
  TEAM_DISSOLVE_CONFIRM_TTL_MS,
  TEAM_INVITATION_TTL_MS,
  displayTeamTitle,
  parseTeamName,
  parseTeamTitle,
  teamLeaveBlockMessage,
  type TeamLeaveBlockReason,
} from "@/lib/community-team-command-rules";
import { enqueueTeamInvitationNotice, teamInviteDeliveryAvailable } from "@/lib/team-invitation-notify";
import { requestTeamSpaceMemberSync, requestTeamSpaceProvisionForCreator } from "@/lib/discord-team-space-hooks";
import { teamSpaceQueueEnabled } from "@/lib/discord-team-space-queue";
import { resolveTeamCommandContext } from "@/lib/discord-team-command";
import type { DiscordActionRow } from "@/lib/discord-rest";
import type { TeamCommandOption, TeamCommandReply, TeamManageSubcommand } from "@/lib/discord-team-manage-types";
import { plural } from "@/lib/plural";

/**
 * Sous-commandes de gestion de `/equipe` : creer, inviter, quitter, dissoudre, titre, infos. Les réponses sont ÉPHÉMÈRES (la
 * couche d'appel répond en privé). Aucun appel Discord direct : accès au salon, MP d'invitation et message de bienvenue passent
 * par la file de notifications ; le salon est UN SEUL salon textuel privé (`discord-team-space-*`).
 *
 * Droits : n'importe quel membre invite, quitte et consulte ; `titre` et `dissoudre` sont réservés au CRÉATEUR (`createdById`).
 * Un titre est honorifique : aucune règle ne le lit.
 */

/** Limite de débit des invitations : 60 par minute et par inviteur (une par seconde sans blocage, une équipe de 50 s'invite en moins d'une minute). */
export const TEAM_INVITE_RATE = { limit: 60, windowMs: 60_000 } as const;

const snowflake = /^[0-9]{16,20}$/;
const plain = (value: string) => value.replace(/[@#`*_~|<>\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
const MAX_CONTENT = 1_900;

const option = (options: TeamCommandOption[], name: string): string => {
  const value = options.find((candidate) => candidate.name === name)?.value;
  return typeof value === "string" ? value.trim() : "";
};

export const TEAM_DISSOLVE_CONFIRM_PREFIX = "gn:equipe:dis:";
export const TEAM_DISSOLVE_CANCEL_PREFIX = "gn:equipe:non:";

/** Boutons de confirmation de dissolution : l'échéance n'est qu'un garde de péremption, l'autorité est revérifiée au clic. */
export function teamDissolveComponents(teamId: string, now: number = Date.now()): DiscordActionRow[] {
  return [{ type: 1, components: [
    { type: 2, style: 4, label: "Dissoudre l’équipe", custom_id: `${TEAM_DISSOLVE_CONFIRM_PREFIX}${teamId}:${(now + TEAM_DISSOLVE_CONFIRM_TTL_MS).toString(36)}` },
    { type: 2, style: 2, label: "Annuler", custom_id: `${TEAM_DISSOLVE_CANCEL_PREFIX}${teamId}` },
  ] }];
}

export function parseTeamDissolveComponent(customId: string): { kind: "confirm"; teamId: string; expiresAt: number } | { kind: "cancel"; teamId: string } | null {
  const confirm = /^gn:equipe:dis:([a-zA-Z0-9_-]{1,64}):([0-9a-z]{1,12})$/.exec(customId);
  if (confirm) return { kind: "confirm", teamId: confirm[1], expiresAt: Number.parseInt(confirm[2], 36) };
  const cancel = /^gn:equipe:non:([a-zA-Z0-9_-]{1,64})$/.exec(customId);
  return cancel ? { kind: "cancel", teamId: cancel[1] } : null;
}

/** Lien du salon d'équipe. Le serveur vient de la ligne `DiscordTeamSpace` (jamais d'une saisie). */
export const teamChannelUrl = (guildId: string, channelId: string) => `https://discord.com/channels/${guildId}/${channelId}`;

async function myTeam(userId: string, communityId: string) {
  const scopedDb = scopedPrisma({ communityIds: [communityId], includesDefault: false });
  const row = await scopedDb.communityTeamMember.findFirst({
    where: { userId, communityId, user: { memberships: { some: { communityId, status: "ACTIVE" } } } },
    select: { team: { select: { id: true, name: true, createdById: true, captainId: true, maxMembers: true } } },
  });
  return { scopedDb, team: row?.team ?? null };
}

const NO_TEAM = "Tu n’as pas d’équipe dans ce serveur. Crée la tienne avec `/equipe creer`.";

async function createTeam(userId: string, communityId: string, options: TeamCommandOption[]): Promise<TeamCommandReply> {
  const name = parseTeamName(option(options, "nom"));
  if (!name.ok) return name.message;
  const result = await createCommunityTeam({
    userId, communityId, gameId: null, name: name.value,
    description: TEAM_COMMAND_DEFAULT_DESCRIPTION, platform: TEAM_COMMAND_DEFAULT_PLATFORM, maxMembers: TEAM_COMMAND_MAX_MEMBERS,
  });
  if (result !== "created") {
    return {
      limit: "Tu as déjà créé 3 équipes ces dernières 24 h.",
      duplicate_name: "Une équipe de ce serveur porte déjà ce nom : choisis-en un autre.",
      already_team: "Tu fais déjà partie d’une équipe de cette communauté : quitte-la d’abord (`/equipe quitter`).",
      cooldown: "Tu dois attendre la fin de ton délai de 7 jours avant de rejoindre ou créer une autre équipe.",
      invalid_game: "L’équipe n’a pas pu être créée.",
      unavailable: "Les équipes ne sont pas disponibles pour ton compte GameNight.",
    }[result];
  }
  // Un seul salon textuel privé, créé par la file des espaces (no-op sans les verrous existants).
  await requestTeamSpaceProvisionForCreator({ communityId, userId });
  return `✅ Équipe **${name.value}** créée : tu en es le chef (jusqu’à ${TEAM_COMMAND_MAX_MEMBERS} joueurs).${teamSpaceQueueEnabled() ? " Son salon privé est préparé automatiquement." : ""}\nInvite tes amis avec \`/equipe inviter membre:@ami\`.`;
}

const INVITE_MESSAGES = {
  unavailable: "Les équipes ne sont pas disponibles pour ton compte GameNight.",
  no_team: NO_TEAM,
  self: "Tu fais déjà partie de ton équipe.",
  invitee_unknown: "Cette personne doit d’abord se connecter à GameNight (une fois suffit) avant de pouvoir être invitée.",
  invitee_not_member: "Cette personne doit d’abord se connecter à GameNight sur ce serveur avant de pouvoir être invitée.",
  already_member: "Cette personne fait déjà partie de ton équipe.",
  invitee_in_team: "Cette personne fait déjà partie d’une équipe de ce serveur : elle doit d’abord la quitter.",
  cooldown: "Cette personne vient de quitter une équipe : elle doit attendre 7 jours avant d’en rejoindre une autre.",
  full: `Ton équipe est complète (${TEAM_COMMAND_MAX_MEMBERS} joueurs).`,
  too_many_pending: "Trop d’invitations sont en attente pour ton équipe : attends que certaines soient acceptées ou expirent.",
  dm_off: "Cette personne a choisi de ne pas recevoir de messages privés du bot : elle peut rejoindre via GameNight, ou te demander de réactiver ses messages.",
} as const;

async function invite(userId: string, communityId: string, options: TeamCommandOption[], memberIsBot: boolean): Promise<TeamCommandReply> {
  const targetId = option(options, "membre");
  if (!snowflake.test(targetId)) return "Indique la personne à inviter avec l’option `membre`.";
  if (memberIsBot) return "Tu ne peux pas inviter un bot.";
  if (!teamInviteDeliveryAvailable()) {
    return "Les invitations par message privé ne sont pas encore activées sur ce serveur. La personne peut rejoindre une équipe qui recrute avec `/equipe liste` puis `/equipe rejoindre`.";
  }
  // Limite PARTAGÉE entre instances (action sensible : un MP par invitation) : 60 par minute et par inviteur.
  if (!await checkSharedRateLimit(userId, "teamInvite", TEAM_INVITE_RATE)) {
    return `Trop d’invitations en peu de temps (${TEAM_INVITE_RATE.limit} par minute au maximum) : réessaie dans un instant.`;
  }
  const result = await inviteToTeam(userId, communityId, targetId);
  if (result.status !== "invited" && result.status !== "already_invited") return INVITE_MESSAGES[result.status];
  // Rejouer une invitation encore valable ré-enfile le MP sans doublon (même événement, même livraison).
  const queued = await enqueueTeamInvitationNotice({
    communityId, teamId: result.teamId, invitationId: result.invitationId, invitedAt: result.invitedAt, inviteeId: result.inviteeId,
  });
  if (queued === "error") return "L’invitation n’a pas pu être envoyée pour le moment : réessaie dans un instant.";
  const days = Math.round(TEAM_INVITATION_TTL_MS / 86_400_000);
  return result.status === "invited"
    ? `✅ Invitation envoyée à <@${targetId}> par message privé (valable ${days} jours). Si ses messages privés sont fermés, tu en seras prévenu.`
    : `<@${targetId}> a déjà une invitation en attente pour ton équipe (valable ${days} jours).`;
}

async function leave(userId: string, communityId: string, discordId: string): Promise<TeamCommandReply> {
  const { team } = await myTeam(userId, communityId);
  if (!team) return NO_TEAM;
  const result = await leaveCommunityTeam(userId, communityId, team.id);
  if (result === "left") {
    await requestTeamSpaceMemberSync({ communityId, teamId: team.id, discordId });
    return `Tu as quitté l’équipe **${plain(team.name)}** et ton accès à son salon est retiré. Un délai de 7 jours s’applique avant de rejoindre une autre équipe.`;
  }
  if (result === "active_challenges" || result === "open_report_or_appeal" || result === "confirm_dissolution" || result === "leader") {
    return teamLeaveBlockMessage(result satisfies TeamLeaveBlockReason, { isCreator: team.createdById === userId });
  }
  return result === "unavailable" ? "Les équipes ne sont pas disponibles pour ton compte GameNight." : NO_TEAM;
}

async function dissolve(userId: string, communityId: string): Promise<TeamCommandReply> {
  const { scopedDb, team } = await myTeam(userId, communityId);
  if (!team) return NO_TEAM;
  if (team.createdById !== userId) return "Seul le créateur de l’équipe peut la dissoudre. Pour partir, utilise `/equipe quitter`.";
  const blocked = await dissolutionBlocker(scopedDb as never, communityId, team.id);
  if (blocked) return teamLeaveBlockMessage(blocked, { isCreator: true });
  const members = await scopedDb.communityTeamMember.count({ where: { teamId: team.id, communityId } });
  return {
    content: `⚠️ Dissoudre l’équipe **${plain(team.name)}** ? Ses ${members} ${plural(members, "membre")} ${plural(members, "sera retiré", "seront retirés")} et son salon privé sera supprimé. Cette action est définitive. Confirme dans les 5 minutes.`,
    components: teamDissolveComponents(team.id),
  };
}

async function title(userId: string, communityId: string, options: TeamCommandOption[]): Promise<TeamCommandReply> {
  const targetId = option(options, "membre");
  if (!snowflake.test(targetId)) return "Indique le membre avec l’option `membre`.";
  const parsed = parseTeamTitle(option(options, "titre"));
  if (!parsed.ok) return parsed.message;
  const result = await setTeamMemberTitle(userId, communityId, targetId, parsed.value);
  if (result === "set") {
    return parsed.value === null
      ? `✅ Titre de <@${targetId}> retiré (il redevient « Membre »). Les titres sont honorifiques : ils ne donnent aucun droit.`
      : `✅ Titre de <@${targetId}> : « ${parsed.value} ». Les titres sont honorifiques : ils ne donnent aucun droit.`;
  }
  return {
    unavailable: "Les équipes ne sont pas disponibles pour ton compte GameNight.",
    no_team: NO_TEAM,
    not_creator: "Seul le créateur de l’équipe peut donner un titre.",
    target_unknown: "Cette personne n’a pas de compte GameNight.",
    target_not_member: "Cette personne ne fait pas partie de ton équipe.",
  }[result];
}

async function infos(userId: string, communityId: string, now: Date = new Date()): Promise<TeamCommandReply> {
  const { scopedDb, team } = await myTeam(userId, communityId);
  if (!team) return NO_TEAM;
  const [members, space, pending, undelivered] = await Promise.all([
    scopedDb.communityTeamMember.findMany({
      where: { teamId: team.id, communityId, user: { memberships: { some: { communityId, status: "ACTIVE" } } } },
      orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
      select: { userId: true, title: true, user: { select: { discordName: true } } },
    }),
    scopedDb.discordTeamSpace.findUnique({ where: { teamId: team.id }, select: { channelId: true, guildId: true, archived: true, deletedAt: true } }),
    scopedDb.communityTeamInvitation.count({ where: { teamId: team.id, communityId, status: "PENDING", expiresAt: { gt: now } } }),
    scopedDb.communityTeamInvitation.findMany({
      where: { teamId: team.id, communityId, status: "UNDELIVERED" }, orderBy: { invitedAt: "desc" }, take: 10, select: { invitee: { select: { discordName: true } } },
    }),
  ]);
  const leaderId = team.captainId ?? team.createdById;
  const lines = [`🛡️ **${plain(team.name)}** — ${members.length}/${team.maxMembers} membres`];
  const shown = members.slice(0, 50).map((member) => `• ${plain(member.user.discordName) || "membre"} — ${displayTeamTitle(member.title, member.userId === leaderId)}`);
  lines.push(...shown);
  lines.push(space && !space.deletedAt && !space.archived
    ? `Salon : ${teamChannelUrl(space.guildId, space.channelId)}`
    : "Salon : pas encore créé (il apparaît automatiquement).");
  if (pending) lines.push(`Invitations en attente : ${pending}`);
  if (undelivered.length) lines.push(`Invitations non remises (messages privés fermés) : ${undelivered.map((row) => plain(row.invitee.discordName)).join(", ")}`);
  return lines.join("\n").slice(0, MAX_CONTENT);
}

/** Exécute une sous-commande de gestion. Le contexte (compte lié, équipes activées, bon serveur) est le même que `/equipe liste`. */
export async function runTeamManageCommand(input: {
  guildId: string; discordId: string; subcommand: TeamManageSubcommand; options: TeamCommandOption[]; targetIsBot?: boolean;
}): Promise<TeamCommandReply> {
  const context = await resolveTeamCommandContext(input.guildId, input.discordId);
  if (!context.ok) return context.message;
  const { userId, communityId } = context;
  switch (input.subcommand) {
    case "creer": return createTeam(userId, communityId, input.options);
    case "inviter": return invite(userId, communityId, input.options, input.targetIsBot === true);
    case "quitter": return leave(userId, communityId, input.discordId);
    case "dissoudre": return dissolve(userId, communityId);
    case "titre": return title(userId, communityId, input.options);
    case "infos": return infos(userId, communityId);
  }
}
