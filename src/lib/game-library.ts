import type { Game, UserGameSource } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { memberUserWhere, resolveActiveCommunityScope } from "@/lib/community-isolation";
import type { FilterableGame } from "@/lib/game-filters";
import type { IgdbGameDetails } from "@/lib/igdb";
import { isProfileVisibilityEnabled, profileVisibilityWhere } from "@/lib/profile-visibility";

/**
 * `Game.igdbDetails` est un `Json?` en base — même pattern de cast que
 * `src/lib/game-details.ts`. `ownershipSource` optionnel : renseigné
 * uniquement par `/bibliotheque` (biblio perso, un seul possesseur par
 * jeu dans ce contexte), voir `FilterableGame.ownershipSource`.
 */
export function toFilterableGame(
  game: Game,
  ownershipSource?: UserGameSource
): FilterableGame {
  return {
    id: game.id,
    source: game.source,
    isCoop: game.isCoop,
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    igdbDetails: game.igdbDetails as unknown as IgdbGameDetails | null,
    ownershipSource,
  };
}

/** Même communauté active pour les jeux, leurs possesseurs et les compteurs. */
async function libraryMemberWhere(viewerId: string) {
  return {
    AND: [
      memberUserWhere(await resolveActiveCommunityScope(viewerId)),
      isProfileVisibilityEnabled() ? { OR: [{ id: viewerId }, profileVisibilityWhere()] } : {},
    ],
  };
}

export async function getGroupLibraryMembers(viewerId: string) {
  return prisma.user.findMany({
    where: await libraryMemberWhere(viewerId),
    select: { id: true, discordName: true },
    orderBy: [{ discordName: "asc" }, { id: "asc" }],
  });
}

export async function getGroupLibraryGames(viewerId: string, selectedUserIds: string[] = []) {
  const user = await libraryMemberWhere(viewerId);
  const participants = [...new Set(selectedUserIds)];
  if (participants.length > 100) return [];
  if (participants.length) {
    const valid = await prisma.user.count({ where: { AND: [user, { id: { in: participants } }] } });
    // Ne jamais réduire silencieusement la sélection : cela élargirait le résultat.
    if (valid !== participants.length) return [];
  }
  return prisma.game.findMany({
    where: {
      userGames: { some: { owned: true, user } },
      AND: participants.map(userId => ({ userGames: { some: { userId, owned: true, user } } })),
    },
    include: {
      userGames: {
        where: { owned: true, user },
        include: { user: { select: { id: true, discordName: true, discordAvatar: true } } },
      },
    },
    orderBy: { name: "asc" },
  });
}

/** La fiche d'un jeu réutilise le même périmètre que sa carte de bibliothèque. */
export async function getGameOwners(viewerId: string, gameId: string) {
  return prisma.userGame.findMany({
    where: { gameId, owned: true, user: await libraryMemberWhere(viewerId) },
    include: { user: { select: { id: true, discordName: true, discordAvatar: true } } },
  });
}

/** Nombre de possesseurs actifs par jeu dans la communauté affichée. */
export async function getGameOwnerCounts(viewerId: string): Promise<Map<string, number>> {
  const rows = await prisma.userGame.groupBy({
    by: ["gameId"],
    where: { owned: true, user: await libraryMemberWhere(viewerId) },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.gameId, r._count._all]));
}

/** Borne haute du slider "possédé par N potes" — nombre total de membres du groupe. */
export async function getTotalUserCount(viewerId: string): Promise<number> {
  return prisma.user.count({ where: await libraryMemberWhere(viewerId) });
}
