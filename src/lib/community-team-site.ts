import { prisma } from "@/lib/prisma";
import { getScopedPrisma } from "@/lib/community-scoped-client";
import { activeTeamMemberWhere, createCommunityTeam } from "@/lib/community-teams";
import { TeamRecruitmentMode } from "@prisma/client";
import { setTeamMemberTitle, type TeamTitleResult } from "@/lib/community-team-invitations";
import { inviteDiscordMemberToTeam, type TeamInviteFlowResult } from "@/lib/community-team-invite-flow";
import {
  TEAM_COMMAND_DEFAULT_PLATFORM,
  TEAM_COMMAND_MAX_MEMBERS,
  parseTeamName,
  parseTeamTitle,
} from "@/lib/community-team-command-rules";

/**
 * Services de la page Équipes qui n'existent pas côté Discord : résolution d'une personne choisie dans la liste (identifiant
 * GameNight) vers son identifiant Discord, liste des invitations reçues et des personnes invitables. Les règles (invitation,
 * titre, réponse) restent celles de `community-team-invitations.ts` : rien n'est dupliqué ici.
 */

/** Identifiant Discord d'un MEMBRE ACTIF de la communauté (sinon null : on ne divulgue rien sur les autres comptes). */
async function activeMemberDiscordId(communityId: string, userId: string): Promise<string | null> {
  const user = await prisma.user.findFirst({
    where: { id: userId, memberships: { some: { communityId, status: "ACTIVE" } } },
    select: { discordId: true },
  });
  return user?.discordId ?? null;
}

/** Invitation depuis le site : mêmes règles et même file de MP que `/equipe inviter`. L'inviteur est TOUJOURS la session. */
export async function inviteMemberFromSite(inviterId: string, communityId: string, inviteeUserId: string): Promise<TeamInviteFlowResult> {
  const discordId = await activeMemberDiscordId(communityId, inviteeUserId);
  if (!discordId) return { status: "invitee_not_member" };
  return inviteDiscordMemberToTeam(inviterId, communityId, discordId);
}

/** Titre depuis le site : réservé au créateur (revérifié par `setTeamMemberTitle`, jamais par un champ du formulaire). */
export async function setTitleFromSite(
  actorId: string, communityId: string, targetUserId: string, rawTitle: string,
): Promise<TeamTitleResult | "invalid"> {
  const parsed = parseTeamTitle(rawTitle);
  if (!parsed.ok) return "invalid";
  const target = await prisma.user.findUnique({ where: { id: targetUserId }, select: { discordId: true } });
  if (!target) return "target_unknown";
  return setTeamMemberTitle(actorId, communityId, target.discordId, parsed.value);
}

export interface ReceivedTeamInvitation {
  id: string;
  teamName: string;
  invitedByName: string;
  expiresAt: Date;
}

/** Invitations EN ATTENTE et non expirées ADRESSÉES à `userId` (état calculé : jamais de cron). */
export async function listReceivedTeamInvitations(userId: string, communityId: string, now: Date = new Date()): Promise<ReceivedTeamInvitation[]> {
  const scopedDb = await getScopedPrisma(userId);
  const rows = await scopedDb.communityTeamInvitation.findMany({
    where: { communityId, inviteeId: userId, status: "PENDING", expiresAt: { gt: now } },
    orderBy: { invitedAt: "desc" },
    take: 20,
    select: { id: true, expiresAt: true, team: { select: { name: true } }, invitedBy: { select: { discordName: true } } },
  });
  return rows.map((row) => ({ id: row.id, teamName: row.team.name, invitedByName: row.invitedBy.discordName, expiresAt: row.expiresAt }));
}

/** Membres actifs de la communauté sans équipe, invitables par un membre de l'équipe (200 au plus, par nom). */
export async function listTeamInviteCandidates(userId: string, communityId: string): Promise<Array<{ id: string; discordName: string }>> {
  const scopedDb = await getScopedPrisma(userId);
  const inTeam = await scopedDb.communityTeamMember.findMany({
    where: { communityId, ...activeTeamMemberWhere(communityId) }, select: { userId: true },
  });
  return prisma.user.findMany({
    where: { id: { notIn: [userId, ...inTeam.map((row) => row.userId)] }, memberships: { some: { communityId, status: "ACTIVE" } } },
    select: { id: true, discordName: true },
    orderBy: [{ discordName: "asc" }, { id: "asc" }],
    take: 200,
  });
}

/** Description d'une famille créée par le nom seul depuis le site (celle de `/equipe creer` parle de Discord). */
const SITE_DEFAULT_DESCRIPTION = "Famille créée depuis le site.";

/** Création par le NOM seul, comme `/equipe creer` : pas de jeu, mêmes plateforme et taille (50 joueurs). */
export async function createTeamByNameFromSite(userId: string, communityId: string, rawName: string, recruitmentMode: TeamRecruitmentMode = TeamRecruitmentMode.OPEN) {
  const name = parseTeamName(rawName);
  if (!name.ok) return "invalid" as const;
  return createCommunityTeam({
    userId, communityId, gameId: null, name: name.value,
    description: SITE_DEFAULT_DESCRIPTION, platform: TEAM_COMMAND_DEFAULT_PLATFORM, maxMembers: TEAM_COMMAND_MAX_MEMBERS,
    recruitmentMode,
  });
}
