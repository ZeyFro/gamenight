import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getScopedPrisma, scopedTransactionPrisma } from "@/lib/community-scoped-client";
import {
  activeTeamMemberWhere,
  canUseTeams,
  getCommunityTeamsCommunityId,
  teamCooldownEndFor,
  teamJoinEligibility,
  waitBeforeSerializationRetry,
} from "@/lib/community-teams";
import { MAX_PENDING_TEAM_INVITATIONS, TEAM_INVITATION_TTL_MS, teamCapacity } from "@/lib/community-team-command-rules";

/**
 * Invitations d'équipe (`/equipe inviter`) et titres honorifiques (`/equipe titre`).
 *
 * Règles :
 * - N'IMPORTE QUEL membre de l'équipe peut inviter ; aucune permission ne dépend d'un titre.
 * - L'invité doit avoir un compte GameNight avec une Membership ACTIVE dans la communauté (sinon refus clair) et ne pas
 *   être dans une équipe de la communauté (une équipe par joueur, délai de 7 jours après un départ).
 * - Une invitation PENDING expire au bout de 7 jours (état calculé : jamais de cron). Réinviter une invitation encore
 *   valable ne fait rien (idempotent : pas de second MP) ; après refus, expiration ou MP non remis, on la réarme.
 * - L'identité de qui répond n'est JAMAIS lue dans le customId : l'appelant passe l'identifiant Discord de la personne qui
 *   clique, et seule l'invitation dont `inviteeId` est cette personne est retrouvée.
 * - Accepter ignore l'ouverture du recrutement (la personne est invitée) mais respecte la capacité, « une équipe par joueur »,
 *   le délai après un départ et la dissolution de l'équipe.
 */

export type TeamInviteFailure =
  | "unavailable" | "no_team" | "self" | "invitee_unknown" | "invitee_not_member" | "already_member" | "invitee_in_team" | "closed"
  | "cooldown" | "full" | "already_invited" | "too_many_pending" | "dm_off";
export type TeamInviteResult =
  /** `already_invited` : invitation encore valable, renvoyée telle quelle pour que l'appelant puisse ré-enfiler le MP sans doublon. */
  | { status: "invited" | "already_invited"; invitationId: string; teamId: string; teamName: string; invitedAt: Date; inviteeId: string; inviteeDiscordId: string }
  /** `cooldownEnd` : avec `cooldown`, fin du délai de l'invité (affichée dans le message de refus). */
  | { status: Exclude<TeamInviteFailure, "already_invited">; cooldownEnd?: Date };

export async function inviteToTeam(
  inviterId: string, communityId: string, inviteeDiscordId: string, now: Date = new Date(),
): Promise<TeamInviteResult> {
  if (await getCommunityTeamsCommunityId(inviterId) !== communityId) return { status: "unavailable" };
  const attempt = () => prisma.$transaction(async (tx): Promise<TeamInviteResult> => {
    if (!await canUseTeams(tx, inviterId, communityId)) return { status: "unavailable" };
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const mine = await scopedDb.communityTeamMember.findFirst({
      where: { userId: inviterId, communityId, ...activeTeamMemberWhere(communityId) },
      select: { teamId: true, team: { select: { id: true, name: true, maxMembers: true, isRecruiting: true, recruitmentMode: true } } },
    });
    if (!mine) return { status: "no_team" };
    if (!mine.team.isRecruiting || mine.team.recruitmentMode === "CLOSED") return { status: "closed" };
    const invitee = await tx.user.findUnique({
      where: { discordId: inviteeDiscordId },
      select: { id: true, silenceReminders: true, memberships: { where: { communityId, status: "ACTIVE" }, select: { id: true } } },
    });
    if (!invitee) return { status: "invitee_unknown" };
    if (invitee.id === inviterId) return { status: "self" };
    if (!invitee.memberships.length) return { status: "invitee_not_member" };
    if (await scopedDb.communityTeamMember.findUnique({ where: { teamId_userId: { teamId: mine.teamId, userId: invitee.id } }, select: { id: true } })) {
      return { status: "already_member" };
    }
    const eligibility = await teamJoinEligibility(tx, invitee.id, communityId);
    if (eligibility === "already_team") return { status: "invitee_in_team" };
    if (eligibility === "cooldown") return { status: "cooldown", cooldownEnd: await teamCooldownEndFor(tx, invitee.id, communityId) ?? undefined };
    // Réglage global « pas de MP de rappel » de la personne invitée : l'invitation par MP n'est pas envoyée.
    if (invitee.silenceReminders) return { status: "dm_off" };
    const members = await scopedDb.communityTeamMember.count({ where: { teamId: mine.teamId, communityId, ...activeTeamMemberWhere(communityId) } });
    if (members >= teamCapacity(mine.team.maxMembers)) return { status: "full" };

    const existing = await scopedDb.communityTeamInvitation.findUnique({
      where: { teamId_inviteeId: { teamId: mine.teamId, inviteeId: invitee.id } },
      select: { id: true, status: true, expiresAt: true, invitedAt: true },
    });
    if (existing?.status === "PENDING" && existing.expiresAt > now) {
      return { status: "already_invited", invitationId: existing.id, teamId: mine.teamId, teamName: mine.team.name, invitedAt: existing.invitedAt, inviteeId: invitee.id, inviteeDiscordId };
    }
    const pending = await scopedDb.communityTeamInvitation.count({
      where: { teamId: mine.teamId, communityId, status: "PENDING", expiresAt: { gt: now }, ...(existing ? { id: { not: existing.id } } : {}) },
    });
    if (pending >= MAX_PENDING_TEAM_INVITATIONS) return { status: "too_many_pending" };

    const fresh = { status: "PENDING" as const, invitedById: inviterId, invitedAt: now, expiresAt: new Date(now.getTime() + TEAM_INVITATION_TTL_MS), decidedAt: null };
    const invitation = existing
      ? await scopedDb.communityTeamInvitation.update({ where: { id: existing.id }, data: fresh, select: { id: true } })
      : await scopedDb.communityTeamInvitation.create({ data: { communityId, teamId: mine.teamId, inviteeId: invitee.id, ...fresh }, select: { id: true } });
    return { status: "invited", invitationId: invitation.id, teamId: mine.teamId, teamName: mine.team.name, invitedAt: now, inviteeId: invitee.id, inviteeDiscordId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  for (let retry = 0; ; retry++) {
    try {
      return await attempt();
    } catch (error) {
      // Deux invitations simultanées de la même personne : la seconde est rejouée et voit la première (ou échoue ici, sans doublon).
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && retry < 2) continue;
      if (await waitBeforeSerializationRetry(error, retry)) continue;
      throw error;
    }
  }
}

async function findInvitationAddressedTo(userId: string, invitationId: string) {
  const scopedDb = await getScopedPrisma(userId);
  return scopedDb.communityTeamInvitation.findFirst({
    where: { id: invitationId, inviteeId: userId },
    select: { id: true, communityId: true, teamId: true },
  });
}

export type TeamInvitationAnswerStatus =
  | "accepted" | "declined" | "already_member" | "already_accepted" | "already_declined" | "expired" | "cancelled" | "stale" | "closed"
  | "dissolved" | "full" | "already_team" | "cooldown" | "unavailable" | "not_found";
export type TeamInvitationAnswer = { status: TeamInvitationAnswerStatus; teamId?: string; teamName?: string; communityId?: string; cooldownEnd?: Date };

/** Réponse à une invitation. `discordId` = la personne qui a cliqué (jamais lue dans le customId). */
export async function answerTeamInvitation(
  input: { invitationId: string; discordId: string; action: "accept" | "decline" }, now: Date = new Date(),
): Promise<TeamInvitationAnswer> {
  const user = await prisma.user.findUnique({ where: { discordId: input.discordId }, select: { id: true } });
  if (!user) return { status: "not_found" };
  // Seule l'invitation ADRESSÉE à cette personne est visible : un autre cliqueur obtient « introuvable ».
  const visible = await findInvitationAddressedTo(user.id, input.invitationId);
  if (!visible) return { status: "not_found" };
  const { communityId, teamId } = visible;

  const attempt = () => prisma.$transaction(async (tx): Promise<TeamInvitationAnswer> => {
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const invitation = await scopedDb.communityTeamInvitation.findFirst({
      where: { id: input.invitationId, inviteeId: user.id, communityId },
      select: { id: true, status: true, expiresAt: true, team: { select: { name: true, maxMembers: true, isRecruiting: true, recruitmentMode: true } } },
    });
    if (!invitation) return { status: "not_found" };
    const base = { teamId, teamName: invitation.team.name, communityId };
    const isMember = Boolean(await scopedDb.communityTeamMember.findUnique({ where: { teamId_userId: { teamId, userId: user.id } }, select: { id: true } }));

    if (input.action === "decline") {
      if (invitation.status === "ACCEPTED") return { status: isMember ? "already_accepted" : "stale", ...base };
      if (invitation.status === "DECLINED" || invitation.status === "CANCELLED") return { status: "declined", ...base };
      await scopedDb.communityTeamInvitation.update({ where: { id: invitation.id }, data: { status: "DECLINED", decidedAt: now } });
      return { status: "declined", ...base };
    }

    if (invitation.status === "ACCEPTED") return { status: isMember ? "already_member" : "stale", ...base };
    if (invitation.status === "DECLINED") return { status: "already_declined", ...base };
    if (invitation.status === "CANCELLED") return { status: "cancelled", ...base };
    if (invitation.expiresAt <= now) return { status: "expired", ...base };
    if (isMember) return { status: "already_member", ...base };
    if (!await canUseTeams(tx, user.id, communityId)) return { status: "unavailable", ...base };
    if (!invitation.team.isRecruiting || invitation.team.recruitmentMode === "CLOSED") return { status: "closed", ...base };
    const active = await scopedDb.communityTeamMember.count({ where: { teamId, communityId, ...activeTeamMemberWhere(communityId) } });
    // Une équipe dissoute n'a plus aucun membre : l'invitation ne la ressuscite pas.
    if (active === 0) return { status: "dissolved", ...base };
    const eligibility = await teamJoinEligibility(tx, user.id, communityId);
    if (eligibility === "cooldown") return { status: eligibility, ...base, cooldownEnd: await teamCooldownEndFor(tx, user.id, communityId) ?? undefined };
    if (eligibility !== "eligible") return { status: eligibility, ...base };
    if (active >= teamCapacity(invitation.team.maxMembers)) return { status: "full", ...base };
    await scopedDb.communityTeamMember.create({ data: { communityId, teamId, userId: user.id } });
    await scopedDb.communityTeamInvitation.update({ where: { id: invitation.id }, data: { status: "ACCEPTED", decidedAt: now } });
    return { status: "accepted", ...base };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  for (let retry = 0; ; retry++) {
    try {
      return await attempt();
    } catch (error) {
      // Double clic simultané : l'autre exécution a déjà ajouté la personne.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { status: "already_member", teamId, communityId };
      if (await waitBeforeSerializationRetry(error, retry)) continue;
      throw error;
    }
  }
}

export type TeamTitleResult =
  | "set" | "unavailable" | "no_team" | "not_creator" | "target_unknown" | "target_not_member";

/**
 * Titre honorifique d'un membre : RÉSERVÉ AU CRÉATEUR de l'équipe (`createdById`, jamais le capitaine ni un titulaire d'un titre).
 * Le titre est un texte d'affichage : aucune règle de ce dépôt ne le lit pour autoriser une action.
 */
export async function setTeamMemberTitle(
  actorId: string, communityId: string, targetDiscordId: string, title: string | null,
): Promise<TeamTitleResult> {
  if (await getCommunityTeamsCommunityId(actorId) !== communityId) return "unavailable";
  return prisma.$transaction(async (tx): Promise<TeamTitleResult> => {
    if (!await canUseTeams(tx, actorId, communityId)) return "unavailable";
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const mine = await scopedDb.communityTeamMember.findFirst({
      where: { userId: actorId, communityId, ...activeTeamMemberWhere(communityId) },
      select: { teamId: true, team: { select: { createdById: true } } },
    });
    if (!mine) return "no_team";
    if (mine.team.createdById !== actorId) return "not_creator";
    const target = await tx.user.findUnique({ where: { discordId: targetDiscordId }, select: { id: true } });
    if (!target) return "target_unknown";
    const updated = await scopedDb.communityTeamMember.updateMany({
      where: { teamId: mine.teamId, communityId, userId: target.id, ...activeTeamMemberWhere(communityId) },
      data: { title },
    });
    return updated.count ? "set" : "target_not_member";
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
