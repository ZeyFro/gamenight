import { getScopedPrisma } from "@/lib/community-scoped-client";
import { listActiveInstantSessions } from "@/lib/instant-sessions";
import { listPlayerClassifieds } from "@/lib/player-classifieds";
import { accessibleSessionWhereFor } from "@/lib/session-access";
import { isProfileVisibilityEnabled, profileVisibilityWhere } from "@/lib/profile-visibility";
import { eveningDate, plannedStarts, plannedTonight, groupTonightByGame, isTonightMessage, tonightSessionWindow } from "@/lib/tonight-rules";

/**
 * Tableau « Qui joue ce soir ? » pour `userId` dans `communityId` :
 * - joueurs dispo ce soir, par jeu (petites annonces au préfixe dédié,
 *   déjà filtrées par communauté, échéance et membres actifs) ;
 * - soirées planifiées de ce soir que l'utilisateur peut voir (créateur ou
 *   invité actif : jamais une soirée privée d'un autre) ;
 * - parties « Jouer maintenant » en cours (ouvertes à tout membre).
 * Lecture seule : aucun appel Discord, aucune notification.
 */
export async function getTonightBoard(userId: string, communityId: string, now: Date) {
  const { from, to } = tonightSessionWindow(now);
  const scopedDb = await getScopedPrisma(userId);
  const date = eveningDate(now);
  const dayOfWeek = date.getUTCDay();
  const [listings, accessibleWhere, instantSessions, members] = await Promise.all([
    listPlayerClassifieds(userId, communityId, now),
    accessibleSessionWhereFor(userId),
    listActiveInstantSessions(userId),
    scopedDb.user.findMany({
      where: {
        memberships: { some: { communityId, status: "ACTIVE" } },
        ...(isProfileVisibilityEnabled() ? { OR: [{ id: userId }, profileVisibilityWhere()] } : {}),
        AND: [{ OR: [{ weeklyAvailability: { some: { dayOfWeek } } }, { availabilityOverrides: { some: { date } } }] }],
      },
      select: {
        id: true, discordName: true,
        weeklyAvailability: { where: { dayOfWeek }, select: { startTime: true, endTime: true } },
        availabilityOverrides: { where: { date }, select: { available: true, startTime: true, endTime: true } },
      },
      orderBy: { discordName: "asc" },
    }),
  ]);
  const sessions = await scopedDb.session.findMany({
    where: {
      AND: [
        accessibleWhere,
        { communityId, status: { in: ["VOTING", "SCHEDULED"] }, date: { gte: from, lt: to } },
      ],
    },
    select: { id: true, date: true, status: true, decidedGame: { select: { name: true } } },
    orderBy: { date: "asc" },
  });
  const mine = listings.filter((l) => l.createdBy.id === userId && isTonightMessage(l.message));

  const players = groupTonightByGame(listings);
  const declared = new Set(players.flatMap((group) => group.players.map((player) => player.id)));
  return {
    players,
    planned: plannedTonight(members, declared),
    plannedStarts: plannedStarts(members),
    myGames: mine.map((l) => l.game.name),
    sessions,
    instantSessions: instantSessions.map((s) => ({
      id: s.id,
      game: s.game.name,
      createdBy: s.createdBy.discordName,
      present: s.presence.length,
    })),
  };
}
