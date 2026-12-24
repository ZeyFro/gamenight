import "server-only";
import type { User } from "@prisma/client";
import type { BadgeStats } from "@/lib/badges";
import { bannerUrlForDisplay, bannerVersion, isBannerAnimationLevelEnabled } from "@/lib/banner-animation";
import { loadViewerBoosterState } from "@/lib/booster-profile";
import { withCommunityReadContext } from "@/lib/community-read-context";
import { getActiveScopedPrisma } from "@/lib/community-scoped-client";
import { loadOwnIdentity } from "@/lib/home-v5";
import type { CommunityProgress } from "@/lib/member-stats";
import { getGlobalRank } from "@/lib/profile-stats";
import { nightLabel, xpBySession, type ProfileNight } from "@/lib/profile-v6-rules";
import { accessibleSessionWhereFor } from "@/lib/session-access";
import { isTcgUsagesActive } from "@/lib/tcg/config";
import { readProfileCards } from "@/lib/tcg/screen-reads";
import { countRewardedTournamentWins } from "@/lib/tournament-wins";
import { getTowerPersonalProgress } from "@/lib/tower-personal-progress";
import { getTowerSeasonHonoursForProfile } from "@/lib/tower-season-awards";
import { nowMs, wallClockNow } from "@/lib/wallclock";

/** Lectures propres au profil V6 (`V6_ENABLED`), en plus de celles de la page : ce que lisait la bannière actuelle, plus vitrine, badges et soirées. */

const NIGHTS_SHOWN = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ProfileMember = User & CommunityProgress;

export function loadProfileV6(user: ProfileMember, communityId: string | null) {
  return withCommunityReadContext(() => load(user, communityId));
}

async function load(user: ProfileMember, communityId: string | null) {
  const scopedDb = await getActiveScopedPrisma(user.id);
  const mine = { userId: user.id, communityId: { in: communityId ? [communityId] : [] } };
  const [identity, cards, booster, honours, tower, globalRank, xpCounts, libraryCount, superlativesWon, tournamentsWon, bets, badges, unlocked, nights] = await Promise.all([
    // Sous le niveau 5, une bannière animée est remplacée par son image fixe : l'adresse d'origine ne doit pas sortir du serveur.
    loadOwnIdentity({ ...user, bannerUrl: bannerUrlForDisplay({ userId: user.id, bannerUrl: user.bannerUrl, xpLifetime: user.xpLifetime }) }),
    isTcgUsagesActive() && communityId ? readProfileCards({ userId: user.id, communityId }, user.id) : null,
    communityId ? loadViewerBoosterState({ userId: user.id, communityId }) : { kind: "DISABLED" as const },
    getTowerSeasonHonoursForProfile(user.id, user.id),
    communityId ? getTowerPersonalProgress({ viewerId: user.id, memberId: user.id, communityId }) : null,
    getGlobalRank(user.xpTotal, user.id),
    // Compteurs des badges, avec les définitions de `src/lib/badges.ts`.
    scopedDb.xpEvent.groupBy({ by: ["reason"], where: { ...mine, reason: { in: ["CREATE_SESSION", "PARTICIPATE", "VOTE", "CHALLENGE_COMPLETE"] } }, _count: { _all: true } }),
    scopedDb.userGame.count({ where: { userId: user.id, owned: true } }),
    scopedDb.superlativeAward.count({ where: { winnerUserId: user.id } }),
    communityId ? countRewardedTournamentWins(user.id, communityId) : 0,
    scopedDb.xpBet.groupBy({ by: ["allIn"], where: { voterId: user.id, won: true }, _count: { _all: true } }),
    scopedDb.badge.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, description: true, active: true, criteria: true } }),
    scopedDb.userBadge.findMany({ where: mine, select: { badgeId: true } }),
    loadNights(user.id, communityId),
  ]);
  const count = (reason: (typeof xpCounts)[number]["reason"]) => xpCounts.find((row) => row.reason === reason)?._count._all ?? 0;
  const badgeStats = {
    sessionsCreated: count("CREATE_SESSION"),
    sessionsParticipated: count("PARTICIPATE"),
    votesCast: count("VOTE"),
    challengesCompleted: count("CHALLENGE_COMPLETE"),
    superlativesWon,
    libraryCount,
    streakCount: user.streakCount,
    accountAgeDays: Math.floor((nowMs() - user.createdAt.getTime()) / DAY_MS),
    betsWon: bets.reduce((sum, row) => sum + row._count._all, 0),
    allInWin: bets.some((row) => row.allIn) ? 1 : 0,
    tournamentsWon,
    tournamentsParticipated: user.tournamentsParticipatedCount,
  } satisfies BadgeStats;
  const still = user.bannerUrl && isBannerAnimationLevelEnabled() ? bannerVersion(user.id, user.bannerUrl) : null;
  return {
    identity,
    stillBannerUrl: still && `/api/profile-banner/${user.id}?v=${still}`,
    showcase: cards && cards.showcase,
    booster,
    honours,
    tower: tower?.status === "PROGRESS" ? tower : null,
    globalRank,
    badges,
    unlockedBadgeIds: new Set(unlocked.map((row) => row.badgeId)),
    badgeStats,
    nights,
  };
}

/**
 * Dernières soirées terminées où le membre a participé (même liste que `/profil/historique` : registre `PARTICIPATE`), limitées à celles
 * qu'il peut encore ouvrir dans le serveur affiché. Une soirée purgée garde son résumé (`SessionResult`), sans joueurs ni XP.
 */
async function loadNights(userId: string, communityId: string | null): Promise<ProfileNight[]> {
  if (!communityId) return [];
  const scopedDb = await getActiveScopedPrisma(userId);
  const [participations, purged] = await Promise.all([
    scopedDb.xpEvent.findMany({ where: { userId, communityId, reason: "PARTICIPATE" }, select: { sourceId: true } }),
    scopedDb.sessionResult.findMany({
      where: { userId, sessionId: null, gameName: { not: null }, sessionDate: { not: null } },
      select: { id: true, gameName: true, gameId: true, sessionDate: true },
      orderBy: { sessionDate: "desc" },
      take: NIGHTS_SHOWN,
    }),
  ]);
  const sessions = await scopedDb.session.findMany({
    where: { AND: [await accessibleSessionWhereFor(userId), { id: { in: participations.map((row) => row.sourceId) }, status: "DONE" }] },
    select: { id: true, date: true, name: true, decidedGame: { select: { name: true, coverUrl: true } } },
    orderBy: { date: "desc" },
    take: NIGHTS_SHOWN,
  });
  const shown = [
    ...sessions.map((session) => ({ date: session.date, session, result: null })),
    ...purged.map((result) => ({ date: result.sessionDate!, session: null, result })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, NIGHTS_SHOWN);

  const ids = shown.flatMap(({ session }) => (session ? [session.id] : []));
  const purgedGameIds = shown.flatMap(({ result }) => (result?.gameId ? [result.gameId] : []));
  const [events, players, games] = await Promise.all([
    ids.length > 0
      ? scopedDb.xpEvent.findMany({
          where: { userId, communityId, OR: [{ sourceId: { in: ids } }, { reason: "SUPERLATIVE_AWARD", OR: ids.map((id) => ({ sourceId: { startsWith: `${id}:` } })) }] },
          select: { sourceId: true, amount: true },
        })
      : [],
    ids.length > 0 ? scopedDb.xpEvent.groupBy({ by: ["sourceId"], where: { communityId, reason: "PARTICIPATE", sourceId: { in: ids } }, _count: { _all: true } }) : [],
    purgedGameIds.length > 0 ? scopedDb.game.findMany({ where: { id: { in: purgedGameIds } }, select: { id: true, coverUrl: true } }) : [],
  ]);
  const xp = xpBySession(events);
  const playersById = new Map(players.map((row) => [row.sourceId, row._count._all]));
  const coverById = new Map(games.map((game) => [game.id, game.coverUrl]));
  const now = wallClockNow();
  return shown.map(({ date, session, result }): ProfileNight => (session
    ? {
        id: session.id,
        game: session.decidedGame?.name ?? session.name ?? "Jeu non renseigné",
        cover: session.decidedGame?.coverUrl ?? null,
        when: nightLabel(date, now),
        players: playersById.get(session.id) ?? null,
        xp: xp.get(session.id) ?? null,
        href: `/sessions/${session.id}`,
      }
    : {
        id: result!.id,
        game: result!.gameName!,
        cover: result!.gameId ? coverById.get(result!.gameId) ?? null : null,
        when: nightLabel(date, now),
        players: null,
        xp: null,
        href: null,
      }));
}

export type ProfileV6 = Awaited<ReturnType<typeof loadProfileV6>>;
