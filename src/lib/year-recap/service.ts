import "server-only";
import { withCommunityReadContext } from "@/lib/community-read-context";
import { scopedPrismaForCommunityId, type ScopedPrisma } from "@/lib/community-scoped-client";
import { prisma } from "@/lib/prisma";
import { isProfileVisibilityEnabled, profileVisibilityWhere } from "@/lib/profile-visibility";
import { MASKED_PLAYER_NAME, blockedWords, publicPlayerName } from "@/lib/public-name";
import type { SessionMember } from "@/lib/session-member";
import { compareAlbumEntries } from "@/lib/tcg/album-rules";
import { CARD_VIEW_SELECT, toCardView, type CardView } from "@/lib/tcg/card-view";
import { isTcgEnabled } from "@/lib/tcg/config";
import { getTowerPersonalProgress } from "@/lib/tower-personal-progress";
import { TOWER_AWARD_PLACES, TOWER_FIRST_AWARDED_SEASON_START, isTowerSeasonAwardsEnabled } from "@/lib/tower-season-awards-rules";
import { badgeLabel } from "@/lib/visible-labels";
import { toWallClock } from "@/lib/wallclock";
import { levelForXp, rankForLevel } from "@/lib/xp";
import { isYearRecapEnabled } from "./config";
import {
  defaultRecapYear, nightMoments, nightPlayers, recapYears, serverNights, topGames, topPlayers, visibleNights, yearWindows, yearRecapExpiredDates,
  type Night, type NightMoments, type RecapGame, type ServerNights,
} from "./rules";

/**
 * Bilan de l'année (S03), en LECTURE SEULE et calculé à la demande : rien n'est enregistré ni envoyé. Le nombre de requêtes ne dépend ni
 * du nombre de joueurs ni du nombre de soirées.
 *
 * Confidentialité : un autre joueur n'est lu que s'il est membre ACTIF du serveur et n'a pas masqué son profil (`visibleMembers`). Tous
 * les chiffres du serveur ne portent que sur ces joueurs, et sur au moins `SERVER_MIN_NIGHTS` soirées. L'activité Steam n'est jamais utilisée.
 */

const SHOWN_BADGES = 4;
const SHOWN_CARDS = 3;

type Windows = ReturnType<typeof yearWindows>;
export interface RecapPlayer { id: string; name: string; avatar: string | null; nights: number; me: boolean }
export interface RecapBadge { name: string; icon: string }

export interface PlayerRecap {
  nights: number;
  wins: number;
  games: (RecapGame & { nights: number })[];
  companions: RecapPlayer[];
  moments: NightMoments | null;
  tournamentsWon: number;
  superlatives: { icon: string; name: string; count: number }[];
  tower: { challenges: number; floors: number; awards: { place: number; season: string }[]; today: { floors: string; rank: string } | null } | null;
  /** `null` : le niveau atteint cette année-là n'est pas connu. */
  grade: { level: number; name: string; levelUps: number } | null;
  badges: { count: number; shown: RecapBadge[] };
  cards: { boosters: number; count: number; best: CardView[] } | null;
}

export interface ServerRecap {
  /** Paliers, comme tous les `nights` de cet écran (voir `serverNights`). */
  nights: number;
  games: (RecapGame & { nights: number })[];
  regulars: RecapPlayer[];
  moments: ServerNights["moments"];
  tower: { challenges: number; floors: number; champions: { season: string; names: string[] }[] } | null;
  badges: number;
  trophies: RecapBadge[];
  boosters: number | null;
  /** Le lecteur a masqué son profil : il n'est compté nulle part. */
  viewerHidden: boolean;
}

export type YearRecap = { year: number; years: number[]; community: string } & ({ view: "moi"; recap: PlayerRecap | null } | { view: "serveur"; recap: ServerRecap | null });

/** `year` absent : l'année proposée par défaut. `null` : interrupteur éteint, adhésion terminée ou année hors de la liste. */
export async function getYearRecap(member: SessionMember, view: "moi" | "serveur", year?: number, now: Date = new Date()): Promise<YearRecap | null> {
  if (!isYearRecapEnabled()) return null;
  return withCommunityReadContext(async () => {
    const { userId, communityId } = member;
    const scopedDb = await scopedPrismaForCommunityId(communityId);
    const wallNow = toWallClock(now);
    const expiredDates = yearRecapExpiredDates(wallNow);
    const [membership, firstEvent, firstSession, firstResult, firstArchive] = await scopedDb.$transaction(async (scopedDb) => Promise.all([
      scopedDb.membership.findFirst({
        where: { userId, communityId, status: "ACTIVE", community: { status: "ACTIVE" } },
        select: { community: { select: { name: true, towerChallengesEnabled: true } } },
      }),
      scopedDb.xpEvent.aggregate({ where: { communityId }, _min: { createdAt: true } }),
      scopedDb.session.aggregate({ where: { status: "DONE" }, _min: { date: true } }),
      scopedDb.sessionResult.aggregate({ _min: { sessionDate: true } }),
      scopedDb.yearRecapParticipation.aggregate({ where: { NOT: expiredDates }, _min: { sessionDate: true } }),
    ]), { isolationLevel: "RepeatableRead" });
    if (!membership) return null;
    const starts = [firstEvent._min.createdAt && toWallClock(firstEvent._min.createdAt), firstSession._min.date, firstResult._min.sessionDate, firstArchive._min.sessionDate]
      .filter((date): date is Date => date !== null);
    const years = recapYears(starts.length > 0 ? new Date(Math.min(...starts.map(Number))) : null, wallNow);
    const chosen = year ?? defaultRecapYear(years, wallNow);
    if (!years.includes(chosen)) return null;

    const context: Context = {
      member, scopedDb, windows: yearWindows(chosen), now, current: chosen === years[0],
      tower: process.env.TOWER_CHALLENGES_ENABLED === "true" && membership.community.towerChallengesEnabled,
    };
    const head = { year: chosen, years, community: membership.community.name };
    return view === "moi" ? { ...head, view, recap: await readPlayer(context) } : { ...head, view, recap: await readServer(context) };
  });
}

interface Context { member: SessionMember; scopedDb: ScopedPrisma; windows: Windows; now: Date; current: boolean; tower: boolean }

async function readPlayer(context: Context): Promise<PlayerRecap | null> {
  const { member: { userId, communityId }, scopedDb, windows: { wall, instant }, now, current } = context;
  const mine = { communityId, userId };
  const tcg = isTcgEnabled();
  const [members, allNights, tower, awards, progress, wins, tournamentsWon, superlatives, stats, topLevel, levelUps, badges, boosters, cards] = await Promise.all([
    visibleMembers(communityId),
    readNights(scopedDb, communityId, wall, toWallClock(now), userId),
    readTower(context, [userId]),
    readAwards(context, [userId]),
    context.tower && current ? getTowerPersonalProgress({ viewerId: userId, memberId: userId, communityId }, now) : null,
    scopedDb.sessionResult.count({ where: { userId, placement: 1, sessionDate: wall } }),
    scopedDb.xpEvent.count({ where: { ...mine, reason: "TOURNAMENT_RESULT", createdAt: instant, OR: [{ sourceId: { endsWith: ":1st" } }, { sourceId: { endsWith: `:1st:${userId}` } }] } }),
    scopedDb.superlativeAward.findMany({ where: { winnerUserId: userId, OR: [{ sessionDate: wall }, { sessionDate: null, createdAt: instant }] }, select: { category: { select: { id: true, name: true, icon: true } } } }),
    scopedDb.communityMemberStats.findUnique({ where: { communityId_userId: mine }, select: { xpLifetime: true } }),
    scopedDb.levelUpEvent.aggregate({ where: { ...mine, createdAt: { lt: instant.lt } }, _max: { level: true } }),
    scopedDb.levelUpEvent.count({ where: { ...mine, createdAt: instant } }),
    scopedDb.userBadge.findMany({ where: { ...mine, unlockedAt: instant }, orderBy: [{ unlockedAt: "desc" }, { id: "asc" }], select: { badge: { select: { name: true, icon: true } } } }),
    tcg ? scopedDb.boosterOpening.count({ where: { ...mine, createdAt: instant } }) : 0,
    tcg ? scopedDb.cardInventory.findMany({ where: { ...mine, quantity: { gt: 0 }, createdAt: instant }, select: { card: { select: CARD_VIEW_SELECT } } }) : [],
  ]);
  const nights = visibleNights(allNights, new Set([...members.keys(), userId]));
  const level = current ? levelForXp(stats?.xpLifetime ?? 0) : topLevel._max.level;
  const awarded = new Map<string, { icon: string; name: string; count: number }>();
  for (const { category } of superlatives) {
    const row = awarded.get(category.id) ?? { icon: category.icon, name: category.name, count: 0 };
    row.count += 1;
    awarded.set(category.id, row);
  }

  const empty = nights.length === 0 && wins === 0 && tournamentsWon === 0 && superlatives.length === 0 && tower.challenges === 0
    && awards.length === 0 && levelUps === 0 && badges.length === 0 && boosters === 0 && cards.length === 0;
  if (empty) return null;
  return {
    nights: nights.length,
    wins,
    games: topGames(nights),
    companions: topPlayers(nights, userId).map((row) => toPlayer(row, members, userId)),
    moments: nightMoments(nights),
    tournamentsWon,
    superlatives: [...awarded.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "fr")),
    tower: context.tower ? {
      challenges: tower.challenges,
      floors: tower.floors,
      awards: awards.map(({ place, seasonName }) => ({ place, season: seasonName })),
      today: progress?.status === "PROGRESS" ? { floors: progress.floorsClimbed, rank: progress.rank } : null,
    } : null,
    grade: level === null ? null : { level, name: rankForLevel(level).name, levelUps },
    badges: { count: badges.length, shown: badges.slice(0, SHOWN_BADGES).map(({ badge }) => ({ ...badge, name: badgeLabel(badge.name) })) },
    cards: tcg ? { boosters, count: cards.length, best: cards.map(({ card }) => toCardView(card)).sort((a, b) => compareAlbumEntries(b, a)).slice(0, SHOWN_CARDS) } : null,
  };
}

async function readServer(context: Context): Promise<ServerRecap | null> {
  const { member: { userId, communityId }, scopedDb, windows: { wall, instant } } = context;
  const members = await visibleMembers(communityId);
  const ids = [...members.keys()];
  const theirs = { communityId, userId: { in: ids } };
  const tcg = isTcgEnabled();
  const [allNights, tower, awards, badges, trophies, boosters] = await Promise.all([
    readNights(scopedDb, communityId, wall, toWallClock(context.now)),
    readTower(context, ids),
    readAwards(context, ids, 1),
    scopedDb.userBadge.count({ where: { ...theirs, unlockedAt: instant } }),
    scopedDb.groupAchievement.findMany({ where: { communityId, unlockedAt: instant }, orderBy: [{ unlockedAt: "desc" }, { id: "asc" }], select: { name: true, icon: true } }),
    tcg ? scopedDb.boosterOpening.count({ where: { ...theirs, createdAt: instant } }) : null,
  ]);
  // Rien ne distingue « aucune soirée » de « trop peu » : l'écran est le même.
  const nights = serverNights(visibleNights(allNights.map((night) => ({ ...night, withViewer: night.players.has(userId) })), new Set(ids)), (id) => members.get(id)!.name);
  if (nights.nights === 0 && tower.challenges === 0 && awards.length === 0 && badges === 0 && trophies.length === 0 && !boosters) return null;
  const champions = new Map<string, string[]>();
  for (const { seasonName, userId: champion } of awards) champions.set(seasonName, [...(champions.get(seasonName) ?? []), members.get(champion)!.name]);
  return {
    ...nights,
    regulars: nights.regulars.map((row) => toPlayer(row, members, userId)),
    tower: context.tower ? { ...tower, champions: [...champions].map(([season, names]) => ({ season, names })) } : null,
    badges,
    trophies,
    boosters,
    viewerHidden: isProfileVisibilityEnabled() && !members.has(userId),
  };
}

type Members = Map<string, { name: string; avatar: string | null }>;

/** Seuls joueurs qui peuvent apparaître chez les autres. Un pseudo filtré est remplacé, et son avatar retiré avec lui. */
async function visibleMembers(communityId: string): Promise<Members> {
  const users = await prisma.user.findMany({
    where: { memberships: { some: { communityId, status: "ACTIVE" } }, ...profileVisibilityWhere() },
    select: { id: true, discordName: true, discordAvatar: true },
  });
  const words = blockedWords();
  return new Map(users.map(({ id, discordName, discordAvatar }) => {
    const name = publicPlayerName(discordName, words);
    return [id, { name, avatar: name === MASKED_PLAYER_NAME ? null : discordAvatar }];
  }));
}

function toPlayer({ userId, nights }: { userId: string; nights: number }, members: Members, viewerId: string): RecapPlayer {
  return { id: userId, nights, me: userId === viewerId, ...members.get(userId)! };
}

/**
 * Soirées TERMINÉES : lignes vivantes, puis archive A68 (12 mois), puis
 * résultats détachés historiques. PARTICIPATE est versé dès la fin du vote :
 * on ne le lit jamais seul pour reconstituer une soirée annulée ou déjà effacée.
 */
async function readNights(scopedDb: ScopedPrisma, communityId: string, wall: Windows["wall"], wallNow: Date, onlyFor?: string): Promise<Night[]> {
  const expiredDates = yearRecapExpiredDates(wallNow);
  // Même snapshot pour les soirées vivantes, l'archive et les résultats détachés.
  // Une purge concurrente ne doit ni ajouter deux fois ni faire disparaître une soirée.
  const { sessions, archived, erased, participations, covers } = await scopedDb.$transaction(async (scopedDb) => {
    const sessions = await scopedDb.session.findMany({
      where: { status: "DONE", date: wall },
      select: { id: true, date: true, decidedGame: { select: { id: true, name: true, coverUrl: true } }, attendance: { select: { userId: true, present: true } } },
    });
    const [archived, erased] = await Promise.all([
      scopedDb.yearRecapParticipation.findMany({
        where: { communityId, sessionDate: wall, NOT: expiredDates },
        select: { sessionKey: true, userId: true, gameId: true, gameName: true, sessionDate: true },
      }),
      scopedDb.sessionResult.findMany({
        where: { sessionId: null, sessionDate: wall, userId: onlyFor, OR: [{ yearRecapArchived: false }, expiredDates] },
        select: { userId: true, gameId: true, gameName: true, sessionDate: true },
      }),
    ]);
    const archivedGames = [...new Set([...archived, ...erased].flatMap((row) => row.gameId ?? []))];
    const [participations, covers] = await Promise.all([
      sessions.length > 0
        ? scopedDb.xpEvent.findMany({ where: { communityId, reason: "PARTICIPATE", sourceId: { in: sessions.map((session) => session.id) } }, select: { userId: true, sourceId: true } })
        : [],
      archivedGames.length > 0 ? scopedDb.game.findMany({ where: { id: { in: archivedGames } }, select: { id: true, coverUrl: true } }) : [],
    ]);
    return { sessions, archived, erased, participations, covers };
  }, { isolationLevel: "RepeatableRead" });
  const participants = new Map<string, string[]>();
  for (const { userId, sourceId } of participations) {
    const row = participants.get(sourceId);
    if (row) row.push(userId);
    else participants.set(sourceId, [userId]);
  }
  const nights: Night[] = sessions.map(({ id, date, decidedGame, attendance }) => ({
    at: date,
    game: decidedGame && { id: decidedGame.id, name: decidedGame.name, cover: decidedGame.coverUrl },
    players: nightPlayers(participants.get(id) ?? [], attendance),
    live: true,
  }));
  const coverById = new Map(covers.map((game) => [game.id, game.coverUrl]));
  const liveIds = new Set(sessions.map(({ id }) => id));
  const archiveNights = new Map<string, Night & { players: Set<string> }>();
  for (const { sessionKey, userId, gameId, gameName, sessionDate } of archived) {
    if (liveIds.has(sessionKey)) continue;
    const night = archiveNights.get(sessionKey) ?? {
      at: sessionDate, game: gameId && gameName ? { id: gameId, name: gameName, cover: coverById.get(gameId) ?? null } : null,
      players: new Set<string>(), live: true, // participants connus, mêmes filtres/seuils que les lignes vivantes
    };
    night.players.add(userId);
    archiveNights.set(sessionKey, night);
  }
  const summaries = new Map<string, Night & { players: Set<string> }>();
  for (const { userId, gameId, gameName, sessionDate } of erased) {
    const key = `${sessionDate!.getTime()}:${gameId}`;
    const night = summaries.get(key) ?? {
      at: sessionDate!, game: gameId && gameName ? { id: gameId, name: gameName, cover: coverById.get(gameId) ?? null } : null, players: new Set<string>(), live: false,
    };
    night.players.add(userId);
    summaries.set(key, night);
  }
  nights.push(...archiveNights.values(), ...summaries.values());
  return onlyFor === undefined ? nights : nights.filter((night) => night.players.has(onlyFor));
}

/** Défis réussis et étages gagnés dans l'année, seul ou en équipe (mêmes sources que le podium). Un défi d'équipe compte une fois. */
async function readTower({ tower, scopedDb, member: { communityId }, windows: { instant } }: Context, userIds: string[]): Promise<{ challenges: number; floors: number }> {
  if (!tower) return { challenges: 0, floors: 0 };
  const [solo, team] = await Promise.all([
    scopedDb.towerChallengeAttempt.aggregate({
      where: { communityId, userId: { in: userIds }, teamId: null, status: "APPROVED", rewardedAt: instant }, _count: { _all: true }, _sum: { rewardFloors: true },
    }),
    scopedDb.towerChallengeAttemptParticipant.findMany({
      where: { communityId, userId: { in: userIds }, rewardedAt: instant, attempt: { teamId: { not: null }, status: "APPROVED" } },
      select: { attemptId: true, attempt: { select: { rewardFloors: true } } },
    }),
  ]);
  return {
    challenges: solo._count._all + new Set(team.map((row) => row.attemptId)).size,
    floors: (solo._sum.rewardFloors ?? 0) + team.reduce((sum, row) => sum + row.attempt.rewardFloors, 0),
  };
}

/** Podiums des saisons de la Tour attribués dans l'année. */
async function readAwards({ tower, scopedDb, member: { communityId }, windows: { instant } }: Context, userIds: string[], maxPlace = TOWER_AWARD_PLACES) {
  if (!tower || !isTowerSeasonAwardsEnabled()) return [];
  return scopedDb.towerSeasonAward.findMany({
    where: { communityId, userId: { in: userIds }, place: { gte: 1, lte: maxPlace }, seasonStartAt: { gte: TOWER_FIRST_AWARDED_SEASON_START }, awardedAt: instant },
    orderBy: [{ seasonStartAt: "asc" }, { place: "asc" }, { userId: "asc" }],
    select: { userId: true, place: true, seasonName: true },
  });
}
