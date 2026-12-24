import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isMemberOfCommunity } from "@/lib/community-isolation";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { activeTeamMemberWhere } from "@/lib/community-teams";
import { isMissionsEnabled } from "@/lib/missions/config";
import { profileVisibilityWhere } from "@/lib/profile-visibility";
import { isSteamPlayXpEnabled } from "@/lib/steam-play-xp-rules";
import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";
import { computeFactionWar } from "./activity";
import { isFactionWarEnabled } from "./config";
import { factionCountsAt, factionWarPeriod, type Faction, type FactionSource, type FactionStanding } from "./rules";

/** Joueurs nommés dans le classement d'un camp. */
export const FACTION_CAMP_LIMIT = 5;

export interface CampMember { userId: string; name: string; avatar: string | null; points: number; rank: number; isMe: boolean }
export interface FactionLast { name: string; standings: FactionStanding[]; reward: { points: number; tier: number; won: boolean } | null }
export interface FactionWarScreen {
  teamsOpen: boolean;
  /** Guerre du mois ; nul tant que la route planifiée ne l'a pas ouverte. */
  war: { name: string; endAt: Date; daysLeft: number; standings: FactionStanding[] } | null;
  family: Faction | null;
  /** `countsAt` : quand mes points compteront pour ma famille ; nul si c'est déjà le cas, ou sans famille. */
  me: { points: number; today: number; campPoints: number; rank: number | null; countsAt: Date | null };
  camp: CampMember[];
  sources: FactionSource[];
  /** Dernière guerre close. */
  last: FactionLast | null;
  /** Une guerre finie attend sa clôture. */
  closing: boolean;
}

const storedStandings = z.array(z.object({
  teamId: z.string(), name: z.string(), color: z.string().nullable(), emblem: z.string().nullable(), points: z.number(), members: z.number(), rank: z.number().nullable(),
}));

/** Écran `/factions`, en lecture seule. `null` : plus membre. L'appelant a contrôlé l'interrupteur, revérifié ici. */
export async function readFactionWar({ userId, communityId }: { userId: string; communityId: string }, now: Date = new Date()): Promise<FactionWarScreen | null> {
  if (!isFactionWarEnabled() || !(await isMemberOfCommunity(userId, communityId))) return null;
  const scopedDb = scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });
  const period = factionWarPeriod(now);
  const [community, current, last, unclosed, membership] = await Promise.all([
    prisma.community.findUnique({ where: { id: communityId }, select: { communityTeamsEnabled: true, towerChallengesEnabled: true } }),
    scopedDb.factionWar.findUnique({ where: { communityId_startAt: { communityId, startAt: period.startAt } } }),
    scopedDb.factionWar.findFirst({ where: { communityId, closedAt: { not: null } }, orderBy: { startAt: "desc" } }),
    scopedDb.factionWar.count({ where: { communityId, closedAt: null, endAt: { lte: now } } }),
    scopedDb.communityTeamMember.findFirst({ where: { communityId, userId }, select: { joinedAt: true, team: { select: { id: true, name: true, color: true, emblem: true } } } }),
  ]);
  const { id: teamId, ...identity } = membership?.team ?? { id: null };
  const family = teamId ? ({ teamId, ...identity } as Faction) : null;

  const screen: FactionWarScreen = {
    teamsOpen: community?.communityTeamsEnabled ?? false,
    war: null, family, me: { points: 0, today: 0, campPoints: 0, rank: null, countsAt: null }, camp: [], last: null, closing: unclosed > 0,
    sources: [
      ...(isMissionsEnabled() ? ["dailyMission", "weeklyMission"] as const : []),
      "validatedSession",
      ...(process.env.TOWER_CHALLENGES_ENABLED === "true" && community?.towerChallengesEnabled ? ["floor"] as const : []),
      ...(isSteamPlayXpEnabled() ? ["steamHour"] as const : []),
    ],
  };
  if (!screen.teamsOpen) return screen;

  if (last) {
    const reward = await scopedDb.factionWarReward.findUnique({
      where: { communityId_userId_warStartAt: { communityId, userId, warStartAt: last.startAt } }, select: { points: true, tier: true, won: true },
    });
    screen.last = { name: factionWarPeriod(last.startAt).name, standings: storedStandings.parse(last.standings), reward };
  }
  if (!current) return screen;

  const { contributions, standings } = await computeFactionWar(prisma, communityId, current, now);
  screen.war = { name: period.name, endAt: current.endAt, daysLeft: Math.ceil((current.endAt.getTime() - now.getTime()) / 86_400_000), standings };
  const countsAt = membership && factionCountsAt(membership.joinedAt);
  screen.me = {
    points: contributions.byMember.get(userId) ?? 0, today: contributions.onDay(userId, getTowerParisDayKey(now)),
    campPoints: 0, rank: null, countsAt: countsAt && countsAt > now ? countsAt : null,
  };
  const points = family && contributions.byTeam.get(family.teamId);
  if (!family || !points) return screen;

  // Les profils masqués sont retirés AVANT de calculer les places : aucune place sautée ne les trahit. On se voit toujours soi-même.
  const members = await prisma.user.findMany({
    where: { AND: [
      { communityTeamMemberships: { some: { communityId, teamId: family.teamId } } }, activeTeamMemberWhere(communityId).user, { OR: [{ id: userId }, profileVisibilityWhere()] },
    ] },
    select: { id: true, discordName: true, discordAvatar: true },
  });
  const rows = members.map((member) => ({ userId: member.id, name: member.discordName, avatar: member.discordAvatar, points: points.get(member.id) ?? 0, isMe: member.id === userId }))
    .filter((row) => row.points > 0).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, "fr"));
  const camp = rows.map((row): CampMember => ({ ...row, rank: 1 + rows.findIndex((other) => other.points === row.points) }));
  const mine = camp.find(({ isMe }) => isMe);
  screen.me = { ...screen.me, campPoints: mine?.points ?? 0, rank: mine?.rank ?? null };
  screen.camp = camp.filter((row, index) => index < FACTION_CAMP_LIMIT || row.isMe);
  return screen;
}
