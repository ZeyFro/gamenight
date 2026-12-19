import { z } from "zod";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { prisma } from "@/lib/prisma";
import { getScopedPrisma, scopedPrisma } from "@/lib/community-scoped-client";
import { checkRateLimit } from "@/lib/rate-limit";
import { editSetupResponse } from "@/lib/discord-rest";
import { dissolveCommunityTeam } from "@/lib/community-teams";
import { answerTeamInvitation, type TeamInvitationAnswer } from "@/lib/community-team-invitations";
import { teamLeaveBlockMessage } from "@/lib/community-team-command-rules";
import { teamCooldownMessage } from "@/lib/team-cooldown";
import { parseTeamInviteComponent } from "@/lib/team-invitation-notify";
import { parseTeamDissolveComponent, teamChannelUrl } from "@/lib/discord-team-manage";
import { listTeamMemberDiscordIds, requestTeamSpaceAfterDissolution, requestTeamSpaceMemberSync } from "@/lib/discord-team-space-hooks";
import type { InteractionOutput } from "@/lib/discord-interactions";

/**
 * Boutons de `/equipe` : « Accepter » / « Refuser » d'une invitation (MP) et « Dissoudre » / « Annuler » (message privé de
 * `/equipe dissoudre`). Route PUBLIQUE signée : la signature est vérifiée avant (`discord-interactions.ts`), l'horodatage borné ici.
 *
 * L'IDENTITÉ est celle de l'utilisateur Discord qui clique (`member.user.id` en serveur, `user.id` en MP), JAMAIS un
 * identifiant lu dans le customId : une invitation n'est retrouvée que si elle est adressée à cette personne, la dissolution que
 * si cette personne est le créateur de l'équipe. Réponse différée (`type 6`) puis édition du message d'origine : les boutons
 * disparaissent, un second clic n'a plus rien à cliquer (et un rejeu répond sans effet).
 */
const snowflake = z.string().regex(/^[0-9]{16,20}$/);
const interactionSchema = z.object({
  type: z.literal(3),
  id: snowflake,
  application_id: snowflake,
  token: z.string().min(1).max(2048),
  guild_id: snowflake.optional(),
  member: z.object({ user: z.object({ id: snowflake }) }).optional(),
  user: z.object({ id: snowflake }).optional(),
  message: z.object({ id: snowflake }),
  data: z.object({ custom_id: z.string().min(1).max(100), component_type: z.literal(2) }),
});

const ANSWER_MESSAGES: Record<Exclude<TeamInvitationAnswer["status"], "accepted" | "declined" | "cooldown">, string> = {
  already_member: "Tu fais déjà partie de cette famille.",
  already_accepted: "Tu as déjà accepté cette invitation.",
  already_declined: "Tu as déjà refusé cette invitation : demande une nouvelle invitation si tu changes d’avis.",
  expired: "Cette invitation a expiré : demande une nouvelle invitation.",
  cancelled: "Cette invitation n’est plus valable.",
  closed: "Cette famille a fermé son recrutement et cette invitation ne peut plus être acceptée.",
  stale: "Cette invitation a déjà été utilisée : demande une nouvelle invitation.",
  dissolved: "Cette famille n’existe plus.",
  full: "Cette famille est complète.",
  already_team: "Tu fais déjà partie d’une famille de ce serveur : quitte-la d’abord (`/famille quitter`), puis redemande une invitation.",
  unavailable: "Les familles ne sont pas disponibles pour ton compte GameNight.",
  not_found: "Cette invitation ne t’est pas destinée ou n’existe plus.",
};

const clean = (value: string) => value.replace(/[@#`*_~|<>\\]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);

async function channelLine(communityId: string, teamId: string): Promise<string> {
  const scopedDb = scopedPrisma({ communityIds: [communityId], includesDefault: false });
  const space = await scopedDb.discordTeamSpace.findUnique({
    where: { teamId }, select: { channelId: true, guildId: true, archived: true, deletedAt: true },
  });
  return space && !space.deletedAt && !space.archived
    ? `\nSalon de la famille : ${teamChannelUrl(space.guildId, space.channelId)} (l’accès est activé dans quelques instants).`
    : "\nSon salon privé apparaîtra automatiquement.";
}

async function answerInvitation(kind: "accept" | "decline", invitationId: string, discordId: string): Promise<string> {
  const answer = await answerTeamInvitation({ invitationId, discordId, action: kind });
  if (answer.status === "declined") return `Invitation refusée${answer.teamName ? ` : tu ne rejoins pas **${clean(answer.teamName)}**` : ""}. Rien d’autre ne se passe.`;
  if (answer.status === "cooldown") return teamCooldownMessage("self", answer.cooldownEnd);
  if (answer.status !== "accepted") return ANSWER_MESSAGES[answer.status];
  // Accès au salon privé : file des espaces (aucun appel Discord direct, no-op sans les verrous existants).
  await requestTeamSpaceMemberSync({ communityId: answer.communityId!, teamId: answer.teamId!, discordId });
  return `✅ Bienvenue dans la famille **${clean(answer.teamName ?? "")}** !${await channelLine(answer.communityId!, answer.teamId!)}\n\`/famille infos\` montre les membres.`;
}

async function findVisibleTeam(userId: string, teamId: string) {
  const scopedDb = await getScopedPrisma(userId);
  return scopedDb.communityTeam.findFirst({ where: { id: teamId }, select: { communityId: true, createdById: true, name: true } });
}

async function dissolveFromButton(teamId: string, expiresAt: number, discordId: string): Promise<string> {
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return "Cette confirmation a expiré : relance `/equipe dissoudre`.";
  const user = await prisma.user.findUnique({ where: { discordId }, select: { id: true } });
  if (!user) return "Seul le créateur de la famille peut la dissoudre.";
  const team = await findVisibleTeam(user.id, teamId);
  // L'autorité est RELUE ici : le customId ne désigne qu'une équipe, jamais une personne.
  if (!team || team.createdById !== user.id) return "Seul le créateur de la famille peut la dissoudre.";
  const formerMemberDiscordIds = await listTeamMemberDiscordIds(team.communityId, teamId);
  const result = await dissolveCommunityTeam(user.id, team.communityId, teamId, { authority: "creator" });
  if (result === "dissolved") {
    await requestTeamSpaceAfterDissolution({ communityId: team.communityId, teamId, actorUserId: user.id, formerMemberDiscordIds });
    return `✅ La famille **${clean(team.name)}** est dissoute : ses membres sont libérés et son salon privé va être supprimé.`;
  }
  if (result === "active_challenges" || result === "open_report_or_appeal") return teamLeaveBlockMessage(result, { isCreator: true });
  return result === "unavailable" ? "Les familles ne sont pas disponibles pour ton compte GameNight." : "Cette famille est déjà dissoute ou tu n’en es plus le créateur.";
}

export function handleSignedTeamComponent(input: unknown, timestamp: string | null): InteractionOutput {
  const parsed = interactionSchema.safeParse(input);
  if (!parsed.success) return { status: 400 };
  const interaction = parsed.data;
  const stamp = Number(timestamp);
  // La signature seule n'expire pas : un corps signé ancien n'est jamais rejoué.
  if (!Number.isFinite(stamp) || Math.abs(Date.now() / 1000 - stamp) > 300) return { status: 400 };
  if (interaction.application_id !== process.env.DISCORD_CLIENT_ID) return { status: 400 };
  const discordId = interaction.member?.user.id ?? interaction.user?.id;
  if (!discordId) return { status: 400 };
  const customId = interaction.data.custom_id;
  const invitation = parseTeamInviteComponent(customId);
  const dissolve = invitation ? null : parseTeamDissolveComponent(customId);
  if (!invitation && !dissolve) return { status: 400 };
  const { application_id: applicationId, token } = interaction;
  if (!checkRateLimit(discordId, "discord-equipe-button", { limit: 20, windowMs: 60_000 })) {
    return { status: 200, body: { type: 4, data: { content: "Trop de requêtes, réessaie dans une minute.", flags: 64, allowed_mentions: { parse: [] } } } };
  }
  return {
    status: 200,
    // Acquittement sans nouveau message ; le message d'origine est édité ensuite (boutons retirés).
    body: { type: 6 },
    runTeam: async () => {
      let content: string;
      try {
        if (invitation) content = await answerInvitation(invitation.kind, invitation.invitationId, discordId);
        else if (dissolve?.kind === "confirm") content = await dissolveFromButton(dissolve.teamId, dissolve.expiresAt, discordId);
        else content = "Dissolution annulée : la famille est conservée.";
      } catch (error) {
        persistServerError("discord-equipe-button", error, { route: "discord/interactions" });
        logger.error("discord-equipe-button", error, { customId });
        content = "Ta demande n’a pas pu être traitée. Réessaie dans un instant ; vérifie ta famille dans GameNight.";
      }
      const sent = await editSetupResponse({ applicationId, token, content, components: [], deadline: new Date(Date.now() + 10_000) });
      if (!sent.ok) logger.error("discord-equipe-button", "Réponse Discord non livrée.", { kind: sent.kind });
    },
  };
}
