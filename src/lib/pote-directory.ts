import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { creationMemberUserWhere } from "@/lib/community-isolation";
import { profileVisibilityWhere } from "@/lib/profile-visibility";
import { friendPairKey, normalizeFriendSearch, relationFor, type FriendRelation, FRIEND_SEARCH_MIN_LENGTH } from "@/lib/friends-rules";
import { isPoteFavoritesEnabled, directoryPageCount, directorySkip, normalizeDirectoryPage, POTE_DIRECTORY_PAGE_SIZE } from "@/lib/pote-favorites-rules";
import { publicPlayerName } from "@/lib/public-name";

/**
 * Liste/recherche de joueurs de `/potes` : TOUJOURS côté serveur et paginée (20 par page), jamais 5 644 membres
 * chargés dans le navigateur. Sans recherche (`rawQuery` vide), liste TOUS les membres actifs de la communauté,
 * triés par pseudo — la recherche n'est qu'un filtre appliqué à cette même liste, jamais un mode séparé. Périmètre :
 * membres ACTIFS de la communauté active de l'appelant, jamais soi, jamais un profil masqué, jamais un autre
 * serveur. Le pseudo Discord est cherché sans tenir compte de la casse ; l'identifiant Discord complet (flocon) est
 * accepté tel quel. Aucune donnée de profil n'est renvoyée : seulement pseudo, avatar, identifiant Discord (pour le
 * lien « Discord »), relation d'ami et état de favori — l'ouverture d'une fiche repasse par `getPoteAccess`.
 */
export interface DirectoryHit {
  id: string;
  name: string;
  avatar: string | null;
  discordId: string;
  relation: FriendRelation;
  favorite: boolean;
}

export interface DirectoryPage {
  query: string;
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  hits: DirectoryHit[];
}

const EMPTY: DirectoryPage = { query: "", page: 1, pageCount: 1, pageSize: POTE_DIRECTORY_PAGE_SIZE, total: 0, hits: [] };

export async function searchCommunityMembers(viewerId: string, rawQuery: unknown, rawPage: unknown = 1): Promise<DirectoryPage> {
  const raw = typeof rawQuery === "string" ? rawQuery.replace(/\s+/g, " ").trim() : "";
  const page = normalizeDirectoryPage(rawPage);
  // Sans recherche : pas de filtre sur le pseudo, la liste complète (triée, paginée) est renvoyée.
  let searchCondition: Prisma.UserWhereInput = {};
  let query = "";
  if (raw) {
    // Le pseudo Discord est normalisé (longueur bornée, insensible à la casse). Les jokers SQL LIKE (`%` et `_`)
    // sont retirés : une recherche « % » ne doit pas lister toute la communauté.
    const nameQuery = normalizeFriendSearch(raw.replace(/[%_]/g, " "));
    // L'identifiant Discord complet (flocon, 17-20 chiffres en prod ; chaîne libre en test)
    // est accepté tel quel, sans limite de longueur côté recherche exacte.
    const discordIdQuery = raw.length >= FRIEND_SEARCH_MIN_LENGTH ? raw : null;
    if (!nameQuery && !discordIdQuery) return { ...EMPTY, query: raw, page };
    query = nameQuery ?? raw;
    const orConditions: Prisma.UserWhereInput[] = [];
    if (nameQuery) orConditions.push({ discordName: { contains: nameQuery, mode: "insensitive" } });
    if (discordIdQuery) orConditions.push({ discordId: discordIdQuery });
    searchCondition = { OR: orConditions };
  }
  const where: Prisma.UserWhereInput = {
    AND: [
      { id: { not: viewerId } },
      await creationMemberUserWhere(viewerId),
      profileVisibilityWhere(),
      searchCondition,
    ],
  };
  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: [{ discordName: "asc" }, { id: "asc" }],
      skip: directorySkip(page),
      take: POTE_DIRECTORY_PAGE_SIZE,
      select: { id: true, discordName: true, discordAvatar: true, discordId: true },
    }),
  ]);
  const pageCount = directoryPageCount(total);
  if (users.length === 0) return { query, page, pageCount, pageSize: POTE_DIRECTORY_PAGE_SIZE, total, hits: [] };
  const ids = users.map((user) => user.id);
  const favoritesEnabled = isPoteFavoritesEnabled();
  const [relations, favorites] = await Promise.all([
    prisma.friendship.findMany({
      where: { pairKey: { in: ids.map((id) => friendPairKey(viewerId, id)) } },
      select: { pairKey: true, requesterId: true, status: true },
    }),
    favoritesEnabled
      ? prisma.poteFavorite.findMany({ where: { ownerId: viewerId, targetId: { in: ids } }, select: { targetId: true } })
      : Promise.resolve([] as { targetId: string }[]),
  ]);
  const relationByKey = new Map(relations.map((row) => [row.pairKey, row]));
  const favoriteIds = new Set(favorites.map((row) => row.targetId));
  return {
    query,
    page,
    pageCount,
    pageSize: POTE_DIRECTORY_PAGE_SIZE,
    total,
    hits: users.map((user) => ({
      id: user.id,
      name: publicPlayerName(user.discordName),
      avatar: user.discordAvatar,
      discordId: user.discordId,
      relation: relationFor(viewerId, user.id, relationByKey.get(friendPairKey(viewerId, user.id)) ?? null),
      favorite: favoriteIds.has(user.id),
    })),
  };
}
