import { checkSharedRateLimit } from "@/lib/shared-rate-limit";
import { inviteToTeam, type TeamInviteFailure } from "@/lib/community-team-invitations";
import { enqueueTeamInvitationNotice, teamInviteDeliveryAvailable } from "@/lib/team-invitation-notify";

/** Limite de débit des invitations : 60 par minute et par inviteur (une par seconde sans blocage, une équipe de 50 s'invite en moins d'une minute). */
export const TEAM_INVITE_RATE = { limit: 60, windowMs: 60_000 } as const;

export type TeamInviteFlowResult =
  | { status: "invited" | "already_invited" }
  | { status: Exclude<TeamInviteFailure, "already_invited"> | "delivery_off" | "rate" | "queue_error"; cooldownEnd?: Date };

/**
 * Chemin UNIQUE d'une invitation d'équipe, partagé par `/equipe inviter` (Discord) et la page Équipes (site) : livraison par MP
 * disponible, limite de débit PARTAGÉE (un MP par invitation), règles de `inviteToTeam` (n'importe quel membre invite), puis MP
 * en file. Rejouer une invitation encore valable ré-enfile le MP sans doublon. Les messages affichés restent à l'appelant.
 */
export async function inviteDiscordMemberToTeam(userId: string, communityId: string, inviteeDiscordId: string): Promise<TeamInviteFlowResult> {
  if (!teamInviteDeliveryAvailable()) return { status: "delivery_off" };
  if (!await checkSharedRateLimit(userId, "teamInvite", TEAM_INVITE_RATE)) return { status: "rate" };
  const result = await inviteToTeam(userId, communityId, inviteeDiscordId);
  if (result.status !== "invited" && result.status !== "already_invited") return { status: result.status, cooldownEnd: "cooldownEnd" in result ? result.cooldownEnd : undefined };
  const queued = await enqueueTeamInvitationNotice({
    communityId, teamId: result.teamId, invitationId: result.invitationId, invitedAt: result.invitedAt, inviteeId: result.inviteeId,
  });
  if (queued === "error") return { status: "queue_error" };
  return { status: result.status };
}
