import { Prisma, TeamRecruitmentMode } from "@prisma/client";
import { findActiveMembership } from "@/lib/community-access";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { getScopedPrisma, scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { accessibleSessionWhereFor } from "@/lib/session-access";
import { DEFAULT_COMMUNITY_SLUG } from "@/lib/default-community";
import { recordFactionDepartures } from "@/lib/faction-war/departures";
import { prisma } from "@/lib/prisma";
import { clearTeamRecruiterRoles } from "@/lib/team-recruiter-cleanup";
import { logger } from "@/lib/logger";
import { recordSensitiveOperation } from "@/lib/sensitive-operation-log";
import { wallClockNow } from "@/lib/wallclock";
import { teamCapacity } from "@/lib/community-team-command-rules";
import { teamCooldownEnd } from "@/lib/team-cooldown";
import type { TeamIdentity } from "@/lib/team-identity";

/**
 * Conflit sérialisable (P2034) entre deux inscriptions simultanées : PostgreSQL annule l'une des transactions, qui
 * peut être rejouée. Relancer aussitôt ne suffit pas : tant que la transaction concurrente n'a pas validé, chaque
 * relance est annulée à son tour (4 conflits en 40 ms observés en CI). D'où une courte attente croissante avec une
 * part aléatoire (25, 50, 100, 200, 400 ms + 0 à 25 ms) avant chacune des 5 relances. Au-delà, l'erreur remonte
 * (jamais avalée).
 */
const SERIALIZATION_RETRIES = 5;
function isSerializationConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}
/** Vrai s'il faut relancer : attend d'abord le délai de la relance `retry` (0 = première relance). */
export async function waitBeforeSerializationRetry(error: unknown, retry: number, sleep: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms))): Promise<boolean> {
  if (!isSerializationConflict(error) || retry >= SERIALIZATION_RETRIES) return false;
  await sleep(25 * 2 ** retry + Math.floor(Math.random() * 25));
  return true;
}

export async function getCommunityTeamsCommunityId(userId: string): Promise<string | null> {
  const communityId = await resolveActiveCommunityId(userId);
  if (!communityId) return null;
  const membership = await findActiveMembership(userId, communityId);
  return membership?.community.communityTeamsEnabled ? communityId : null;
}

export const activeTeamMemberWhere = (communityId: string) => ({
  user: { memberships: { some: { communityId, status: "ACTIVE" as const } } },
});

export function rankCommunityTeamMembersByXp(members: { userId: string; discordName: string; xpTotal: number }[]) {
  const rankedMembers = [...members].sort((a, b) => b.xpTotal - a.xpTotal || a.userId.localeCompare(b.userId));
  return { totalXp: rankedMembers.reduce((total, member) => total + member.xpTotal, 0), members: rankedMembers };
}

export async function canUseTeams(tx: Prisma.TransactionClient, userId: string, communityId: string): Promise<boolean> {
  const [membership, community] = await Promise.all([
    tx.membership.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { status: true } }),
    tx.community.findUnique({ where: { id: communityId }, select: { status: true, communityTeamsEnabled: true } }),
  ]);
  return membership?.status === "ACTIVE" && community?.status === "ACTIVE" && community.communityTeamsEnabled;
}

export async function listCommunityTeams(userId: string, communityId: string) {
  const scopedDb = await getScopedPrisma(userId);
  const accessibleSessions = await accessibleSessionWhereFor(userId);
  const teams = await scopedDb.communityTeam.findMany({
    where: { communityId, OR: [{ isRecruiting: true }, { members: { some: {} } }] },
    select: {
      id: true,
      name: true,
      description: true,
      platform: true,
      maxMembers: true,
      isRecruiting: true,
      recruitmentMode: true,
      color: true,
      emblem: true,
      createdById: true,
      captainId: true,
      captain: { select: { discordName: true } },
      _count: { select: { members: { where: activeTeamMemberWhere(communityId) } } },
      game: { select: { name: true } },
      createdBy: { select: { discordName: true, memberships: { where: { communityId, status: "ACTIVE" }, select: { id: true } } } },
      members: { where: activeTeamMemberWhere(communityId), select: {
        title: true, // affichage seul : aucun droit n'en dépend
        userId: true, joinedAt: true, user: { select: { discordName: true, communityMemberStats: { where: { communityId }, select: { xpTotal: true } } } } }, orderBy: { joinedAt: "asc" } },
      sessions: {
        // `Session.date` est une heure murale de Paris, jamais comparable à `new Date()` (instant réel).
        where: { AND: [accessibleSessions, { status: { in: ["VOTING", "SCHEDULED"] }, date: { gte: wallClockNow() } }] },
        select: { id: true, date: true, status: true, decidedGame: { select: { name: true } } },
        orderBy: { date: "asc" },
      },
    },
    orderBy: [{ isRecruiting: "desc" }, { createdAt: "desc" }],
  });
  return teams.map((team) => ({
    ...team,
    xpScore: rankCommunityTeamMembersByXp(team.members.map(({ userId, user }) => ({
      userId, discordName: user.discordName, xpTotal: user.communityMemberStats[0]?.xpTotal ?? 0,
    }))),
  }));
}

export async function listMemberCommunityTeamOptions(userId: string, communityId: string) {
  if (await getCommunityTeamsCommunityId(userId) !== communityId) return [];
  const scopedDb = await getScopedPrisma(userId);
  return scopedDb.communityTeam.findMany({
    where: {
      communityId,
      OR: [{ captainId: userId }, { captainId: null, createdById: userId }],
      members: { some: { userId, ...activeTeamMemberWhere(communityId) } },
    },
    select: { id: true, name: true, members: { where: activeTeamMemberWhere(communityId), select: { userId: true } } },
    orderBy: { name: "asc" },
  }).then((teams) => teams.map((team) => ({ ...team, memberIds: team.members.map(({ userId: memberId }) => memberId) })));
}

export async function canAttachSessionToTeam(userId: string, teamId: string, communityId: string): Promise<boolean> {
  if (await getCommunityTeamsCommunityId(userId) !== communityId) return false;
  const scopedDb = await getScopedPrisma(userId);
  const team = await scopedDb.communityTeam.findFirst({
    where: {
      id: teamId,
      communityId,
      OR: [{ captainId: userId }, { captainId: null, createdById: userId }],
      members: { some: { userId, ...activeTeamMemberWhere(communityId) } },
    },
    select: { id: true },
  });
  return Boolean(team);
}

export async function assertSessionTeamLinkInTransaction(
  tx: Prisma.TransactionClient,
  userId: string,
  teamId: string,
  sessionCommunityId: string | null,
): Promise<void> {
  const defaultCommunity = sessionCommunityId ? null : await tx.community.findUnique({
    where: { slug: DEFAULT_COMMUNITY_SLUG }, select: { id: true },
  });
  const communityId = sessionCommunityId ?? defaultCommunity?.id;
  if (!communityId) throw new Error("invalid_session_team_link");
  const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
  const team = await scopedDb.communityTeam.findFirst({
    where: {
      id: teamId,
      communityId,
      OR: [{ captainId: userId }, { captainId: null, createdById: userId }],
      community: { status: "ACTIVE", communityTeamsEnabled: true },
      members: { some: { userId, communityId, user: { memberships: { some: { communityId, status: "ACTIVE" } } } } },
    },
    select: { id: true },
  });
  if (!team) throw new Error("invalid_session_team_link");
}


/** Must be evaluated in the same serializable transaction as the membership write. */
export async function teamJoinEligibility(tx: Prisma.TransactionClient, userId: string, communityId: string): Promise<"eligible" | "already_team" | "cooldown"> {
  const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
  if (await scopedDb.communityTeamMember.findFirst({ where: { userId, communityId }, select: { id: true } })) return "already_team";
  const membership = await tx.membership.findUnique({
    where: { communityId_userId: { communityId, userId } }, select: { lastTeamLeftAt: true },
  });
  if (teamCooldownEnd(membership?.lastTeamLeftAt)) return "cooldown";
  return "eligible";
}

/** Fin du délai de 7 jours après un départ (null : aucun délai en cours). Sert aux messages de refus « cooldown » : ils disent QUAND réessayer. */
export async function teamCooldownEndFor(
  client: Pick<Prisma.TransactionClient, "membership">, userId: string, communityId: string,
): Promise<Date | null> {
  const membership = await client.membership.findUnique({
    where: { communityId_userId: { communityId, userId } }, select: { lastTeamLeftAt: true },
  });
  return teamCooldownEnd(membership?.lastTeamLeftAt);
}

export type TeamInput = {
  userId: string;
  communityId: string;
  /** Null : équipe créée par `/equipe creer` (nom seul), sans jeu principal. */
  gameId: string | null;
  name: string;
  description: string;
  platform: string;
  maxMembers: number;
  recruitmentMode?: TeamRecruitmentMode;
};

export async function createCommunityTeam(input: TeamInput): Promise<"created" | "limit" | "invalid_game" | "unavailable" | "already_team" | "cooldown" | "duplicate_name"> {
  if (await getCommunityTeamsCommunityId(input.userId) !== input.communityId) return "unavailable";
  const attempt = () => prisma.$transaction(async (tx) => {
    if (!await canUseTeams(tx, input.userId, input.communityId)) return "unavailable";
    const eligible = await teamJoinEligibility(tx, input.userId, input.communityId);
    if (eligible !== "eligible") return eligible;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [input.communityId], includesDefault: false });
    if (input.gameId !== null) {
      const game = await scopedDb.game.findUnique({ where: { id: input.gameId }, select: { id: true } });
      if (!game) return "invalid_game";
    }
    // Nom unique par communauté, sans tenir compte de la casse ; une équipe dissoute (plus aucun membre) ne réserve plus son nom.
    if (await scopedDb.communityTeam.findFirst({
      where: { communityId: input.communityId, name: { equals: input.name, mode: "insensitive" }, members: { some: {} } }, select: { id: true },
    })) return "duplicate_name";
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    if (await scopedDb.communityTeam.count({ where: { communityId: input.communityId, createdById: input.userId, createdAt: { gte: since } } }) >= 3) return "limit";
    const { userId, communityId, gameId, name, description, platform, maxMembers } = input;
    const team = await scopedDb.communityTeam.create({
      data: {
        communityId, gameId, createdById: userId, captainId: userId, name, description, platform, maxMembers,
        recruitmentMode: input.recruitmentMode ?? TeamRecruitmentMode.OPEN,
        isRecruiting: (input.recruitmentMode ?? TeamRecruitmentMode.OPEN) !== TeamRecruitmentMode.CLOSED,
      },
      select: { id: true },
    });
    await scopedDb.communityTeamMember.create({ data: { communityId: input.communityId, teamId: team.id, userId: input.userId } });
    return "created";
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  for (let retry = 0; ; retry++) {
    try {
      return await attempt();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "already_team";
      if (await waitBeforeSerializationRetry(error, retry)) continue;
      throw error;
    }
  }
}

export async function joinCommunityTeam(userId: string, communityId: string, teamId: string, source: "DIRECT" | "INVITE_LINK" | "APPLICATION" = "DIRECT"): Promise<"joined" | "already" | "closed" | "application_required" | "missing" | "unavailable" | "already_team" | "cooldown" | "full"> {
  if (await getCommunityTeamsCommunityId(userId) !== communityId) return "unavailable";
  const attempt = () => prisma.$transaction(async (tx) => {
    if (!await canUseTeams(tx, userId, communityId)) return "unavailable";
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const team = await scopedDb.communityTeam.findFirst({ where: { id: teamId, communityId }, select: { id: true, isRecruiting: true, recruitmentMode: true, maxMembers: true } });
    if (!team) return "missing";
    if (await scopedDb.communityTeamMember.findUnique({ where: { teamId_userId: { teamId, userId } } })) return "already";
    if (!team.isRecruiting || team.recruitmentMode === TeamRecruitmentMode.CLOSED) return "closed";
    if (source === "DIRECT" && team.recruitmentMode === TeamRecruitmentMode.APPLICATION) return "application_required";
    if (source === "DIRECT" && team.recruitmentMode === TeamRecruitmentMode.INVITE_ONLY) return "closed";
    if (source === "APPLICATION" && team.recruitmentMode === TeamRecruitmentMode.INVITE_ONLY) return "closed";
    if (source === "INVITE_LINK" && team.recruitmentMode === TeamRecruitmentMode.APPLICATION) return "application_required";
    const eligible = await teamJoinEligibility(tx, userId, communityId);
    if (eligible !== "eligible") return eligible;
    if (await scopedDb.communityTeamMember.count({ where: { teamId, communityId, ...activeTeamMemberWhere(communityId) } }) >= teamCapacity(team.maxMembers)) return "full";
    await scopedDb.communityTeamMember.create({ data: { communityId, teamId, userId } });
    return "joined";
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  // Relances sur conflit sérialisable (P2034) ; P2002 = déjà membre, à chaque tentative.
  for (let retry = 0; ; retry++) {
    try {
      return await attempt();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "already_team";
      if (await waitBeforeSerializationRetry(error, retry)) continue;
      throw error;
    }
  }
}

/** D5 « inscrite au journal » : la DISSOLUTION elle-même est journalisée au moment où elle est décidée, même si la file des espaces Discord est éteinte. */
export async function recordTeamDissolution(actorId: string, communityId: string, teamId: string, outcome: "manual" | "last_leave" | "account_deleted"): Promise<void> {
  try {
    await recordSensitiveOperation({ actorId, action: "team.dissolve", communityId, target: teamId, outcome });
  } catch (error) {
    logger.warn("community-teams", "Dissolution d'équipe non inscrite au journal.", { teamId, errorType: error instanceof Error ? error.name : "unknown" });
  }
}

/** Défi d'ÉQUIPE « en cours » de cette équipe : tentative rattachée à l'équipe (`teamId`), soumise au vote, ou attribuée ET non expirée.
 * Un défi SOLO (`teamId` nul) n'est jamais compté : il reste au joueur. Une tentative ASSIGNED dont l'échéance est passée n'est plus en
 * cours (aucun statut « expiré » n'existe : sans ce filtre, un vieux défi d'équipe jamais clos bloquait pour toujours). */
function liveTeamAttemptWhere(communityId: string, teamId: string): Prisma.TowerChallengeAttemptWhereInput {
  return { communityId, teamId, OR: [{ status: "SUBMITTED" }, { status: "ASSIGNED", expiresAt: { gt: new Date() } }] };
}

/** Titre du défi d'équipe en cours qui bloque (le plus récent), pour NOMMER le blocage dans le message ; null s'il n'y en a pas. */
export async function blockingTeamChallengeTitle(scopedDb: Prisma.TransactionClient, communityId: string, teamId: string): Promise<string | null> {
  const attempt = await scopedDb.towerChallengeAttempt.findFirst({
    where: liveTeamAttemptWhere(communityId, teamId),
    orderBy: { assignedAt: "desc" },
    select: { title: true },
  });
  return attempt?.title ?? null;
}

/** Blocages COMMUNS de toute dissolution (manuelle ou au départ du dernier membre, D5) : défi non terminé, signalement ouvert sur
 * un des salons enregistrés, contestation Tower ouverte sur un défi de l'équipe. Même lecture partout, jamais deux règles. */
export async function dissolutionBlocker(
  scopedDb: Prisma.TransactionClient, communityId: string, teamId: string,
): Promise<"active_challenges" | "open_report_or_appeal" | null> {
  const pending = await scopedDb.towerChallengeAttempt.count({ where: liveTeamAttemptWhere(communityId, teamId) });
  if (pending) return "active_challenges";
  const space = await scopedDb.discordTeamSpace.findUnique({ where: { teamId }, select: { channelId: true, voiceChannelId: true } });
  const channels = [space?.channelId, space?.voiceChannelId].filter((id): id is string => Boolean(id));
  const openReports = channels.length
    ? await scopedDb.moderationReport.count({ where: { communityId, channelId: { in: channels }, closedAt: null } })
    : 0;
  const openAppeals = await scopedDb.towerChallengeAppeal.count({ where: { communityId, status: "OPEN", attempt: { teamId } } });
  return openReports || openAppeals ? "open_report_or_appeal" : null;
}

/** Départ volontaire. Le capitaine passe la main au plus ancien membre ACTIF (joinedAt, userId) dans la même
 * transaction sérialisable, puis quitte avec le délai habituel ; « leader » seulement s'il est seul.
 */
export async function leaveCommunityTeam(
  userId: string, communityId: string, teamId: string,
  options: { confirmDissolution?: boolean } = {},
): Promise<"left" | "dissolved_last_member" | "confirm_dissolution" | "active_challenges" | "open_report_or_appeal" | "leader" | "missing" | "unavailable"> {
  if (await getCommunityTeamsCommunityId(userId) !== communityId) return "unavailable";
  const attempt = () => prisma.$transaction(async (tx) => {
    if (!await canUseTeams(tx, userId, communityId)) return "unavailable";
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const team = await scopedDb.communityTeam.findFirst({ where: { id: teamId, communityId }, select: { createdById: true, captainId: true } });
    if (!team) return "missing";
    const activeMember = await scopedDb.communityTeamMember.count({
      where: { teamId, communityId, userId, ...activeTeamMemberWhere(communityId) },
    });
    if (!activeMember) return "missing";
    // Prochain membre ACTIF (autre que la personne qui part) : successeur du capitaine, ou preuve que ce départ est le DERNIER.
    // D5 : le dernier départ (capitaine OU non, par exemple capitaine devenu inactif) applique les gardes de la dissolution manuelle.
    const successor = await scopedDb.communityTeamMember.findFirst({
      where: { teamId, communityId, userId: { not: userId }, ...activeTeamMemberWhere(communityId) },
      orderBy: [{ joinedAt: "asc" }, { userId: "asc" }], select: { userId: true },
    });
    if (!successor) {
      const blocked = await dissolutionBlocker(scopedDb, communityId, teamId);
      if (blocked) return blocked;
      if (!options.confirmDissolution) return "confirm_dissolution";
      await scopedDb.communityTeam.updateMany({ where: { id: teamId, communityId }, data: { isRecruiting: false } });
      // Toutes les lignes de membre (y compris celles de comptes devenus inactifs) : l'équipe est réellement vide,
      // sinon l'exécution de la suppression des salons la jugerait « repeuplée » et ne ferait rien.
      await recordFactionDepartures(tx, { communityId, teamId });
      const removed = await scopedDb.communityTeamMember.deleteMany({ where: { teamId, communityId } });
      if (!removed.count) throw new Error("team_leave_member_missing");
      await clearTeamRecruiterRoles(tx, communityId, teamId);
      await tx.membership.update({
        where: { communityId_userId: { communityId, userId } }, data: { lastTeamLeftAt: new Date() },
      });
      return "dissolved_last_member";
    }
    // Un membre qui PARTICIPE à un défi d'équipe en cours de SON équipe ne part pas avant la fin (un défi solo ne bloque jamais).
    const participates = await scopedDb.towerChallengeAttemptParticipant.count({
      where: { communityId, userId, attempt: liveTeamAttemptWhere(communityId, teamId) },
    });
    if (participates) return "active_challenges";
    if ((team.captainId ?? team.createdById) === userId) {
      const changed = await scopedDb.communityTeam.updateMany({
        where: { id: teamId, communityId, captainId: team.captainId },
        data: { captainId: successor.userId, captainLastActivityAt: new Date() },
      });
      if (!changed.count) return "missing";
    }
    await recordFactionDepartures(tx, { communityId, teamId, userId });
    const deleted = await scopedDb.communityTeamMember.deleteMany({ where: { teamId, communityId, userId } });
    if (!deleted.count) throw new Error("team_leave_member_missing"); // annule aussi la passation éventuelle
    await clearTeamRecruiterRoles(tx, communityId, teamId, userId);
    await tx.membership.update({
      where: { communityId_userId: { communityId, userId } }, data: { lastTeamLeftAt: new Date() },
    });
    return "left";
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  for (let retry = 0; ; retry++) {
    try {
      const result = await attempt();
      if (result === "dissolved_last_member") await recordTeamDissolution(userId, communityId, teamId, "last_leave");
      return result;
    } catch (error) {
      if (error instanceof Error && error.message === "team_leave_member_missing") return "missing";
      if (await waitBeforeSerializationRetry(error, retry)) continue;
      throw error;
    }
  }
}

export async function setCommunityTeamRecruitment(userId: string, communityId: string, teamId: string, open: boolean): Promise<"saved" | "full" | "missing" | "unavailable"> {
  if (await getCommunityTeamsCommunityId(userId) !== communityId) return "unavailable";
  return prisma.$transaction(async (tx) => {
    if (!await canUseTeams(tx, userId, communityId)) return "unavailable";
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const team = await scopedDb.communityTeam.findFirst({
      where: { id: teamId, communityId, members: { some: { userId, ...activeTeamMemberWhere(communityId) } } },
      select: {
        createdById: true,
        captainId: true,
        maxMembers: true,
        createdBy: { select: { memberships: { where: { communityId, status: "ACTIVE" }, select: { id: true } } } },
        captain: { select: { memberships: { where: { communityId, status: "ACTIVE" }, select: { id: true } } } },
        members: { where: activeTeamMemberWhere(communityId), orderBy: { joinedAt: "asc" }, take: 1, select: { userId: true } },
        _count: { select: { members: { where: activeTeamMemberWhere(communityId) } } },
      },
    });
    if (!team) return "missing";
    const configuredCaptainId = team.captainId ?? team.createdById;
    const activeCaptain = team.captainId
      ? Boolean(team.captain?.memberships.length)
      : team.createdBy.memberships.length > 0;
    const leaderId = activeCaptain ? configuredCaptainId : team.members[0]?.userId;
    if (leaderId !== userId) return "missing";
    if (open && team._count.members >= teamCapacity(team.maxMembers)) return "full";
    const updated = await scopedDb.communityTeam.updateMany({ where: { id: teamId, communityId }, data: { isRecruiting: open, recruitmentMode: open ? TeamRecruitmentMode.OPEN : TeamRecruitmentMode.CLOSED, captainLastActivityAt: new Date() } });
    return updated.count ? "saved" : "missing";
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function setCommunityTeamRecruitmentMode(
  userId: string, communityId: string, teamId: string, mode: TeamRecruitmentMode,
): Promise<"saved" | "full" | "missing" | "unavailable"> {
  if (await getCommunityTeamsCommunityId(userId) !== communityId) return "unavailable";
  return prisma.$transaction(async (tx) => {
    if (!await canUseTeams(tx, userId, communityId)) return "unavailable";
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const team = await scopedDb.communityTeam.findFirst({
      where: { id: teamId, communityId, members: { some: { userId, ...activeTeamMemberWhere(communityId) } } },
      select: {
        id: true, captainId: true, createdById: true, maxMembers: true,
        createdBy: { select: { memberships: { where: { communityId, status: "ACTIVE" }, select: { id: true } } } },
        captain: { select: { memberships: { where: { communityId, status: "ACTIVE" }, select: { id: true } } } },
        members: { where: activeTeamMemberWhere(communityId), orderBy: { joinedAt: "asc" }, take: 1, select: { userId: true } },
        _count: { select: { members: { where: activeTeamMemberWhere(communityId) } } },
      },
    });
    if (!team) return "missing";
    const captainId = team.captainId ?? team.createdById;
    const captainActive = team.captainId ? Boolean(team.captain?.memberships.length) : team.createdBy.memberships.length > 0;
    const leaderId = captainActive ? captainId : team.members[0]?.userId;
    if (leaderId !== userId) return "missing";
    if (mode !== TeamRecruitmentMode.CLOSED && mode !== TeamRecruitmentMode.INVITE_ONLY && team._count.members >= teamCapacity(team.maxMembers)) return "full";
    const updated = await scopedDb.communityTeam.updateMany({
      where: { id: teamId, communityId },
      data: { recruitmentMode: mode, isRecruiting: mode !== TeamRecruitmentMode.CLOSED, captainLastActivityAt: new Date() },
    });
    return updated.count ? "saved" : "missing";
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/**
 * Identité visuelle (cahier §11.2) : seul le responsable actuel de l'équipe (même règle que le recrutement :
 * capitaine actif, sinon le plus ancien membre actif) peut la changer. Valeurs déjà validées par parseTeamIdentity.
 */
export async function setCommunityTeamIdentity(
  userId: string, communityId: string, teamId: string, identity: TeamIdentity,
): Promise<"saved" | "missing" | "unavailable"> {
  if (await getCommunityTeamsCommunityId(userId) !== communityId) return "unavailable";
  return prisma.$transaction(async (tx) => {
    if (!await canUseTeams(tx, userId, communityId)) return "unavailable";
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const team = await scopedDb.communityTeam.findFirst({
      where: { id: teamId, communityId, members: { some: { userId, ...activeTeamMemberWhere(communityId) } } },
      select: {
        createdById: true,
        captainId: true,
        createdBy: { select: { memberships: { where: { communityId, status: "ACTIVE" }, select: { id: true } } } },
        captain: { select: { memberships: { where: { communityId, status: "ACTIVE" }, select: { id: true } } } },
        members: { where: activeTeamMemberWhere(communityId), orderBy: { joinedAt: "asc" }, take: 1, select: { userId: true } },
      },
    });
    if (!team) return "missing";
    const configuredCaptainId = team.captainId ?? team.createdById;
    const activeCaptain = team.captainId ? Boolean(team.captain?.memberships.length) : team.createdBy.memberships.length > 0;
    const leaderId = activeCaptain ? configuredCaptainId : team.members[0]?.userId;
    if (leaderId !== userId) return "missing";
    const updated = await scopedDb.communityTeam.updateMany({
      where: { id: teamId, communityId },
      data: { color: identity.color, emblem: identity.emblem, captainLastActivityAt: new Date() },
    });
    return updated.count ? "saved" : "missing";
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/** Current captain may hand over to an active member of the same team.
 * The original createdById is never rewritten.
 */
export async function transferCommunityTeamCaptain(
  userId: string, communityId: string, teamId: string, successorId: string,
): Promise<"transferred" | "invalid" | "unavailable"> {
  if (await getCommunityTeamsCommunityId(userId) !== communityId) return "unavailable";
  if (userId === successorId) return "invalid";
  return prisma.$transaction(async tx => {
    if (!await canUseTeams(tx, userId, communityId)) return "unavailable";
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const team = await scopedDb.communityTeam.findFirst({ where: { id: teamId, communityId },
      select: { captainId: true, createdById: true } });
    if (!team || (team.captainId ?? team.createdById) !== userId) return "invalid";
    const eligible = await scopedDb.communityTeamMember.findFirst({
      where: { teamId, communityId, userId: successorId, ...activeTeamMemberWhere(communityId) },
      select: { id: true },
    });
    if (!eligible) return "invalid";
    const changed = await scopedDb.communityTeam.updateMany({
      where: { id: teamId, communityId, captainId: team.captainId },
      data: { captainId: successorId, captainLastActivityAt: new Date() },
    });
    return changed.count ? "transferred" : "invalid";
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

/** Dissolution logique : conserve la ligne d'équipe et ses défis historiques.
 * Libère tous les membres. Seul le capitaine qui dissout prend le délai de 7 jours.
 * Refuse de dissoudre une équipe ayant des défis non terminés.
 */
export async function dissolveCommunityTeam(
  userId: string, communityId: string, teamId: string,
  /** `creator` : seul le CRÉATEUR de l'équipe (`createdById`) dissout (`/equipe dissoudre`) ; défaut : le capitaine. */
  options: { authority?: "captain" | "creator" } = {},
): Promise<"dissolved" | "active_challenges" | "open_report_or_appeal" | "invalid" | "unavailable"> {
  if (await getCommunityTeamsCommunityId(userId) !== communityId) return "unavailable";
  const result = await prisma.$transaction(async tx => {
    if (!await canUseTeams(tx, userId, communityId)) return "unavailable";
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const team = await scopedDb.communityTeam.findFirst({ where: { id: teamId, communityId },
      select: { captainId: true, createdById: true, isRecruiting: true,
        members: { select: { userId: true } } } });
    const authorityId = options.authority === "creator" ? team?.createdById : team && (team.captainId ?? team.createdById);
    if (!team || authorityId !== userId || team.members.length === 0) return "invalid";
    const blocked = await dissolutionBlocker(scopedDb, communityId, teamId);
    if (blocked) return blocked;
    await scopedDb.communityTeam.update({
      where: { id: teamId }, data: { isRecruiting: false },
    });
    await recordFactionDepartures(tx, { communityId, teamId });
    await scopedDb.communityTeamMember.deleteMany({ where: { teamId, communityId } });
    await clearTeamRecruiterRoles(tx, communityId, teamId);
    await tx.membership.update({
      where: { communityId_userId: { communityId, userId } },
      data: { lastTeamLeftAt: new Date() },
    });
    return "dissolved";
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  if (result === "dissolved") await recordTeamDissolution(userId, communityId, teamId, "manual");
  return result;
}
