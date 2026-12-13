import { prisma } from "@/lib/prisma";
import { getCalendarData } from "@/lib/calendar";
import { addDays, buildCalendarHref, getWeekStart } from "@/lib/calendar-dates";
import { todayDateOnly, wallClockNow, DAY_LABELS_MON_FIRST } from "@/lib/wallclock";
import { accessibleSessionWhereFor } from "@/lib/session-access";
import { creationMemberUserWhere, memberUserWhereFor } from "@/lib/community-isolation";
import { getActiveScopedPrisma } from "@/lib/community-scoped-client";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { isFrenchNewsTitle, isLatinScriptNewsTitle } from "@/lib/news-language";
import { reconcileGroupStats } from "@/lib/group-stats-rules";
import { getGroupMemberCounts } from "@/lib/member-counts";
import { badgeLabel } from "@/lib/visible-labels";
import { levelTierLabel } from "@/lib/level-tier-label";
import { tonightSessionWindow } from "@/lib/tonight-rules";

/**
 * Données agrégées pour la home (refonte : "Activité récente", "Stats du
 * groupe", "Dispos de la semaine"). Regroupées ici plutôt que dans les
 * fichiers existants (`calendar.ts`, `scoreboard.ts`, `badges.ts`…) : ces
 * trois fonctions n'ont d'autre consommateur que `/` — même logique que
 * `scoreboard.ts` dédié à `/classement`.
 */

export interface ActivityItem {
  id: string;
  icon: string;
  text: string;
  timestamp: Date;
}

/**
 * Feed "Activité récente" : fusionne 4 types d'événements déjà horodatés
 * en base (soirées terminées, badges débloqués, récompenses superlatives,
 * passages de niveau) et retourne les `limit` plus récents tous types
 * confondus. Pas de pagination (demandé) : on ne récupère que `limit`
 * lignes de CHAQUE type puis on tronque après fusion — largement
 * suffisant, `limit` reste petit (5) et aucun type ne peut à lui seul
 * dominer les 5 lignes si un autre type est plus récent.
 *
 * "Soirée jouée" n'a pas de pseudo naturel (événement de groupe) — on
 * utilise le créateur de la session pour rester cohérent avec le format
 * "icône + pseudo + texte" des 3 autres types. L'horodatage de tri est
 * `session.date` (pas de colonne "marquée DONE le") : cohérent, une
 * session DONE a par construction déjà eu lieu (clôture manuelle ou
 * automatique 6h après le début, cf. PR fix cycle de vie).
 *
 * Confidentialité des soirées — SEULE la ligne "Soirée jouée" (qui expose
 * un nom de jeu et un créateur précis, donc le contenu réel d'une soirée)
 * est restreinte aux soirées visibles par `viewerId`
 * (`accessibleSessionWhere`, src/lib/session-access.ts). Les 3 autres
 * types (badges, superlatifs, niveaux) restent un flux sans filtre de
 * soirée : ce sont des accomplissements personnels affichés partout
 * ailleurs dans l'app (profil, classement), pas le contenu d'une soirée
 * précise — périmètre volontairement limité, documenté comme tel dans docs/archive/README_IMPLEMENTATION_HISTORY_2026-10.md.
 *
 * PR B : communauté active et membres autorisés sont filtrés ensemble.
 * Les badges et niveaux du même membre sur un autre serveur restent invisibles.
 */
export async function getRecentActivity(viewerId: string, limit = 5): Promise<ActivityItem[]> {
  const members = await memberUserWhereFor(viewerId);
  const communityId = await writeCommunityIdForUser(viewerId);
  const progressCommunity = { communityId: { in: communityId ? [communityId] : [] } };
  const scopedDb = await getActiveScopedPrisma(viewerId);
  const [playedSessions, badgeUnlocks, superlativeAwards, levelUps] = await Promise.all([
    scopedDb.session.findMany({
      where: { status: "DONE", ...(await accessibleSessionWhereFor(viewerId)) },
      orderBy: { date: "desc" },
      take: limit,
      select: {
        id: true,
        date: true,
        decidedGame: { select: { name: true } },
        createdBy: { select: { discordName: true } },
      },
    }),
    scopedDb.userBadge.findMany({
      where: { user: members, ...progressCommunity },
      orderBy: { unlockedAt: "desc" },
      take: limit,
      select: {
        id: true,
        unlockedAt: true,
        user: { select: { discordName: true } },
        badge: { select: { name: true, icon: true } },
      },
    }),
    scopedDb.superlativeAward.findMany({
      where: { winner: members },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        createdAt: true,
        winner: { select: { discordName: true } },
        category: { select: { name: true, icon: true } },
      },
    }),
    scopedDb.levelUpEvent.findMany({
      where: { user: members, ...progressCommunity },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        level: true,
        createdAt: true,
        user: { select: { discordName: true } },
      },
    }),
  ]);

  const items: ActivityItem[] = [
    ...playedSessions.map((s) => ({
      id: `session-${s.id}`,
      icon: "🎮",
      text: `Soirée ${s.decidedGame?.name ?? "?"} terminée (par ${s.createdBy.discordName})`,
      timestamp: s.date,
    })),
    ...badgeUnlocks.map((b) => ({
      id: `badge-${b.id}`,
      icon: b.badge.icon,
      text: `${b.user.discordName} a débloqué le badge ${badgeLabel(b.badge.name)}`,
      timestamp: b.unlockedAt,
    })),
    ...superlativeAwards.map((a) => ({
      id: `award-${a.id}`,
      icon: a.category.icon,
      text: `${a.winner.discordName} a gagné ${a.category.name}`,
      timestamp: a.createdAt,
    })),
    ...levelUps.map((l) => ({
      id: `levelup-${l.id}`,
      icon: "🎉",
      text: `${l.user.discordName} est passé à ${levelTierLabel(l.level)}`,
      timestamp: l.createdAt,
    })),
  ];

  items.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  return items.slice(0, limit);
}

export interface GroupStats {
  totalSessionsPlayed: number;
  mostPlayedGame: { name: string; coverUrl: string | null; count: number } | null;
  totalPlayMinutes: number;
  gamePlayTimes: { gameId: string; name: string; playedMinutes: number }[];
  bestActiveStreak: { discordName: string; streakCount: number } | null;
  activePlayers: number;
  /** Membres actifs du serveur affiché, toi compris (dénominateur des joueurs actifs). */
  members: number;
}

const ACTIVE_STREAK_WINDOW_MS = 24 * 60 * 60 * 1000;
const ACTIVE_PLAYER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * "Actif" a deux définitions distinctes ici, assumées : un streak
 * "toujours actif" suit exactement la fenêtre de cassure de
 * `touchStreak` (24h, xp-actions.ts) — au-delà, le streak lui-même serait
 * déjà retombé à 1 au prochain passage. Un "joueur actif" pour le
 * compteur de groupe est une fenêtre plus large (7 jours) — un pote qui
 * n'a pas ouvert l'app depuis 2 jours n'a pas "disparu" du groupe, il n'a
 * juste pas de streak en cours.
 *
 * Chantier nettoyage réel du stockage (V2, suite) — `totalSessionsPlayed`
 * et `mostPlayedGame` ne comptent PLUS de lignes `Session` en direct
 * (`session.count`/`session.groupBy`, cassés par la purge réelle des
 * soirées terminées +7j) : ils lisent exclusivement les compteurs
 * durables `GroupSessionStats`/`GroupGameStat` (src/lib/sessions.ts,
 * `markSessionDone`, seul point d'écriture), jamais un mélange des deux
 * sources — élimine par construction tout risque de double comptage
 * entre soirées encore présentes et soirées déjà purgées. `Game` n'étant
 * jamais purgée par ce chantier, la jointure `name`/`coverUrl` reste
 * fiable à 100% même pour un jeu dont toutes les soirées ont depuis été
 * purgées. `bestActiveStreak`/`activePlayers` restent inchangés : dérivés
 * de `User.streakCount`/`streakLastActiveAt`, jamais de `Session`.
 */
export async function getGroupStats(viewerId: string): Promise<GroupStats> {
  const now = Date.now();
  // Multi-communautés (PR9) : compteurs de la communauté ACTIVE de `viewerId` (isolation
  // allumée ; éteinte, toutes les lignes, comme avant) et joueurs de cette communauté.
  const scopedDb = await getActiveScopedPrisma(viewerId);
  const members = await creationMemberUserWhere(viewerId);
  const communityId = await writeCommunityIdForUser(viewerId);
  const progressCommunity = { communityId: { in: communityId ? [communityId] : [] } };

  const [sessionStats, liveDoneSessions, topGameStats, playTimeStats, gameOccurrences, gamePlayTimes, bestStreakUser, activePlayers, memberCounts] = await Promise.all([
    scopedDb.groupSessionStats.aggregate({ where: progressCommunity, _sum: { totalSessionsPlayed: true } }),
    // Production du 24/11/2026 : « 0 soirée jouée » alors que 28 soirées terminées existaient. Le compteur durable peut être absent ou en
    // retard pour la communauté affichée ; les soirées terminées encore présentes sont la seconde source (jamais additionnées : on garde le plus grand).
    scopedDb.session.count({ where: { status: "DONE" } }),
    scopedDb.groupGameStat.groupBy({
      where: progressCommunity,
      by: ["gameId"],
      _sum: { playCount: true },
      orderBy: { _sum: { playCount: "desc" } },
      take: 1,
    }),
    scopedDb.groupGameStat.aggregate({ where: progressCommunity, _sum: { totalPlayMinutes: true } }),
    // A08 : la somme des occurrences de jeux (toutes lignes) est un plancher plus honnête que le seul jeu le plus joué
    // quand plusieurs jeux totalisent plus de soirées que le compteur `GroupSessionStats` (compteurs divergents).
    scopedDb.groupGameStat.aggregate({ where: progressCommunity, _sum: { playCount: true } }),
    scopedDb.groupGameStat.findMany({
      where: { ...progressCommunity, totalPlayMinutes: { gt: 0 } },
      orderBy: { totalPlayMinutes: "desc" },
      select: { gameId: true, totalPlayMinutes: true, game: { select: { name: true } } },
    }),
    scopedDb.communityMemberStats.findFirst({
      where: {
        user: members,
        ...progressCommunity,
        streakCount: { gt: 0 },
        streakLastActiveAt: { gte: new Date(now - ACTIVE_STREAK_WINDOW_MS) },
      },
      orderBy: { streakCount: "desc" },
      select: { user: { select: { discordName: true } }, streakCount: true },
    }),
    scopedDb.communityMemberStats.count({
      where: { user: members, ...progressCommunity, streakLastActiveAt: { gte: new Date(now - ACTIVE_PLAYER_WINDOW_MS) } },
    }),
    getGroupMemberCounts(viewerId),
  ]);

  const topGame = topGameStats[0]
    ? await prisma.game.findUnique({ where: { id: topGameStats[0].gameId }, select: { name: true, coverUrl: true } })
    : null;

  // Une seule lecture cohérente : jamais « 0 soirée jouée » à côté d’un jeu joué 8 fois, jamais plus de joueurs actifs que de membres.
  const coherent = reconcileGroupStats(
    { totalSessionsPlayed: Math.max(sessionStats._sum.totalSessionsPlayed ?? 0, liveDoneSessions), mostPlayedCount: topGameStats[0]?._sum.playCount ?? null, totalGameOccurrences: gameOccurrences._sum.playCount ?? 0, activePlayers },
    memberCounts.members,
  );
  return {
    totalSessionsPlayed: coherent.totalSessionsPlayed,
    mostPlayedGame:
      topGame && topGameStats[0]
        ? { name: topGame.name, coverUrl: topGame.coverUrl, count: topGameStats[0]._sum.playCount ?? 0 }
        : null,
    totalPlayMinutes: playTimeStats._sum.totalPlayMinutes ?? 0,
    gamePlayTimes: gamePlayTimes.map((game) => ({ gameId: game.gameId, name: game.game.name, playedMinutes: game.totalPlayMinutes })),
    bestActiveStreak: bestStreakUser
      ? { discordName: bestStreakUser.user.discordName, streakCount: bestStreakUser.streakCount }
      : null,
    activePlayers: coherent.activePlayers,
    members: memberCounts.members,
  };
}

export interface GameNewsItem {
  id: string;
  gameName: string;
  gameCoverUrl: string | null;
  title: string;
  url: string;
  publishedAt: Date;
}

const RECENT_NEWS_COUNT = 5;
/** Lignes lues avant classement (Steam renvoie aussi de l'anglais, du russe, etc.). */
const NEWS_CANDIDATES = 60;
/** S11 : un lien de news est affiché dehors, jamais en `http` clair ni en `javascript:`. */
const SAFE_NEWS_URL = /^https:\/\//i;

/**
 * Card "Actu gaming" (Sprint 3) — lit uniquement le cache `GameNews`,
 * jamais l'API Steam elle-même (rafraîchi à part par
 * `runGameNewsBackfill`, cf. ce fichier). Comme le backfill ne peuple
 * JAMAIS cette table pour un jeu hors du top 10 le plus joué au moment où
 * il tourne, un simple tri par `publishedAt` desc sur toute la table
 * suffit à retrouver "les news des jeux les plus joués" sans reference
 * séparée au classement — pas besoin de refiltrer par jeu ici.
 */
export async function getRecentGameNews(limit = RECENT_NEWS_COUNT): Promise<GameNewsItem[]> {
  const news = await prisma.gameNews.findMany({
    orderBy: { publishedAt: "desc" },
    take: NEWS_CANDIDATES,
    select: {
      id: true,
      title: true,
      url: true,
      publishedAt: true,
      game: { select: { name: true, coverUrl: true } },
    },
  });

  // S11 (décision du 30/11/2026, constat du 03/12/2026) : le site est en français et le navigateur traduit le
  // reste, donc une actualité anglaise s'affiche au lieu de vider la carte. Steam publie surtout en anglais :
  // ne garder que les titres français rendait la card muette. Les françaises passent simplement en tête, l'ordre
  // du cache (plus récent d'abord) est conservé à l'intérieur de chaque groupe.
  return news
    .map((n, index) => ({ n, index, french: isFrenchNewsTitle(n.title) }))
    .filter(({ n }) => isLatinScriptNewsTitle(n.title) && SAFE_NEWS_URL.test(n.url))
    .sort((a, b) => Number(b.french) - Number(a.french) || a.index - b.index)
    .slice(0, limit)
    .map(({ n }) => ({
      id: n.id,
      gameName: n.game.name,
      gameCoverUrl: n.game.coverUrl,
      title: n.title,
      url: n.url,
      publishedAt: n.publishedAt,
    }));
}

export interface WeekAvailabilityDay {
  date: Date;
  label: string;
  availableCount: number;
  totalUsers: number;
  href: string;
  isBest: boolean;
}

/** Heure "du soir" représentative pour le mini-aperçu de la semaine — même convention que `AUTO_SCROLL_HOUR` dans `DayTimeline`. */
const EVENING_HOUR = 20;

/**
 * "Dispos de la semaine" : semaine calendaire (lundi→dimanche) contenant
 * aujourd'hui — pas un rolling 7 jours depuis aujourd'hui — cohérent avec
 * les colonnes "Lun→Dim" demandées et avec `DAY_LABELS_MON_FIRST` déjà
 * utilisé ailleurs (dispos hebdo). Les jours déjà passés cette semaine
 * restent affichés (qui était dispo), simplement non mis en avant comme
 * "meilleur jour" s'ils sont dans le passé n'a pas d'importance : le tap
 * renvoie vers `/calendrier?date=...`, qui reste consultable même pour
 * une date passée.
 */
export async function getWeekAvailability(viewerId: string): Promise<WeekAvailabilityDay[]> {
  const weekStart = getWeekStart(todayDateOnly());
  const weekEndExclusive = addDays(weekStart, 7);
  const data = await getCalendarData(weekStart, weekEndExclusive, viewerId);
  const totalUsers = data.users.length;

  const days = data.days.map((day) => {
    const hourData = day.hours.find((h) => h.hour === EVENING_HOUR);
    const availableCount = hourData?.availableUserIds.length ?? 0;
    const dayOfWeek = day.date.getUTCDay();
    const label = DAY_LABELS_MON_FIRST.find((d) => d.dayOfWeek === dayOfWeek)?.label ?? "";
    return {
      date: day.date,
      label,
      availableCount,
      totalUsers,
      href: buildCalendarHref({ date: day.date.toISOString().slice(0, 10), mode: "collectif" }),
      isBest: false,
    };
  });

  const maxCount = Math.max(0, ...days.map((d) => d.availableCount));
  if (maxCount > 0) {
    const bestIndex = days.findIndex((d) => d.availableCount === maxCount);
    if (bestIndex !== -1) days[bestIndex].isBest = true;
  }

  return days;
}

/**
 * Prochaine soirée visible par `viewerId` (VOTING ou SCHEDULED), avec ce qu'il
 * faut pour l'accueil : jeu décidé, covers et votes des propositions. Même
 * requête que la carte « Prochaine soirée » de `src/app/page.tsx`, ici pour
 * l'accueil v2 (`src/lib/home-data.ts`) : l'accès direct à `prisma.session`
 * reste dans ce module (déjà dans `EXISTING_EXCEPTIONS` de
 * `community-scope.test.ts`) plutôt que dans un nouveau fichier.
 * Confidentialité : jamais une soirée privée dont `viewerId` n'est ni créateur
 * ni invité, ni d'une communauté dont il n'est pas membre
 * (`accessibleSessionWhereFor`).
 */
export async function getNextSessionForHome(viewerId: string) {
  const scopedDb = await getActiveScopedPrisma(viewerId);
  const { from, to } = tonightSessionWindow(wallClockNow());
  return scopedDb.session.findFirst({
    where: { status: { in: ["VOTING", "SCHEDULED"] }, date: { gte: from, lte: to }, ...(await accessibleSessionWhereFor(viewerId)) },
    orderBy: { date: "asc" },
    include: {
      decidedGame: { select: { name: true, coverUrl: true } },
      proposals: {
        select: {
          gameId: true,
          game: { select: { coverUrl: true } },
          votes: { select: { userId: true } },
        },
      },
    },
  });
}
