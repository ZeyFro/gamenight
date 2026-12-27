import { prisma } from "@/lib/prisma";
import { getScopedPrisma } from "@/lib/community-scoped-client";
import { activeTeamMemberWhere, getCommunityTeamsCommunityId, joinCommunityTeam, teamCooldownEndFor } from "@/lib/community-teams";
import { teamCapacity } from "@/lib/community-team-command-rules";
import { checkSharedRateLimit } from "@/lib/shared-rate-limit";
import { verifyTeamInviteToken } from "@/lib/team-invite-link";
import { isReadOnlyMode } from "@/lib/read-only";

/**
 * Arrivée par le lien d'invitation d'une équipe. Les règles d'adhésion sont celles de `/equipe rejoindre` (`joinCommunityTeam`,
 * un seul chemin) : membre actif de la communauté de la personne, recrutement ouvert, capacité (règle des 50), une équipe par
 * joueur, délai après un départ. Le jeton ne prouve que « ce lien vient d'un chef » : il n'accorde aucun droit.
 */

/** Jetons invalides par personne : au-delà, plus aucun essai (un jeton ne se devine pas, mais rien n'oblige à le laisser tenter). */
export const TEAM_INVITE_LINK_INVALID_RATE = { limit: 10, windowMs: 15 * 60_000 } as const;

export type TeamInviteLanding =
  | { status: "invalid" } | { status: "unavailable" } | { status: "missing" } | { status: "rate" }
  | { status: "ok"; teamId: string; teamName: string; members: number; capacity: number; recruiting: boolean; isMember: boolean };

/** Ce que la page d'arrivée affiche. Un jeton invalide, expiré ou d'une autre communauté ne dit RIEN de plus (« invalid » / « missing »). */
export async function loadTeamInviteLanding(userId: string, token: string): Promise<TeamInviteLanding> {
  const teamId = verifyTeamInviteToken(token);
  // Pause : le compteur de liens invalides ne peut pas être écrit, et aucune adhésion n'est possible.
  if (!teamId && isReadOnlyMode()) return { status: "invalid" };
  if (!teamId) return await checkSharedRateLimit(userId, "teamInviteLinkInvalid", TEAM_INVITE_LINK_INVALID_RATE) ? { status: "invalid" } : { status: "rate" };
  const communityId = await getCommunityTeamsCommunityId(userId);
  if (!communityId) return { status: "unavailable" };
  const scopedDb = await getScopedPrisma(userId);
  const team = await scopedDb.communityTeam.findFirst({
    where: { id: teamId, communityId },
    select: {
      name: true, isRecruiting: true, maxMembers: true,
      members: { where: activeTeamMemberWhere(communityId), select: { userId: true } },
    },
  });
  // Une équipe dissoute (plus aucun membre actif) n'existe plus : le lien ne la ressuscite pas.
  if (!team || team.members.length === 0) return { status: "missing" };
  return {
    status: "ok", teamId, teamName: team.name, members: team.members.length, capacity: teamCapacity(team.maxMembers),
    recruiting: team.isRecruiting, isMember: team.members.some((member) => member.userId === userId),
  };
}

export type TeamInviteJoinResult =
  | { status: "joined"; communityId: string; teamId: string }
  | { status: Exclude<Awaited<ReturnType<typeof joinCommunityTeam>>, "joined" | "cooldown"> | "invalid" | "rate"; cooldownEnd?: undefined }
  | { status: "cooldown"; cooldownEnd: Date | null };

/** Rejoint l'équipe du lien : jeton revérifié ici (jamais un identifiant d'équipe fourni par le formulaire). */
export async function joinTeamByInviteToken(userId: string, token: string): Promise<TeamInviteJoinResult> {
  const teamId = verifyTeamInviteToken(token);
  if (!teamId) return await checkSharedRateLimit(userId, "teamInviteLinkInvalid", TEAM_INVITE_LINK_INVALID_RATE) ? { status: "invalid" } : { status: "rate" };
  const communityId = await getCommunityTeamsCommunityId(userId);
  if (!communityId) return { status: "unavailable" };
  const result = await joinCommunityTeam(userId, communityId, teamId, "INVITE_LINK");
  if (result === "joined") return { status: "joined", communityId, teamId };
  if (result === "cooldown") return { status: "cooldown", cooldownEnd: await teamCooldownEndFor(prisma, userId, communityId) };
  return { status: result };
}
