import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { creationMemberUserWhere } from "@/lib/community-isolation";
import { profileVisibilityWhere } from "@/lib/profile-visibility";
import { POTE_FAVORITES_MAX, isPoteFavoritesEnabled } from "@/lib/pote-favorites-rules";

/**
 * Favoris personnels de Potes : épingler un membre pour le retrouver vite. Un favori n'envoie AUCUNE demande d'ami,
 * ne prévient personne, ne débloque ni profil masqué, ni fiche complète, ni soirée privée : il ne fait que classer
 * la liste de SON propriétaire. Les mêmes gardes que les amis s'appliquent (membre ACTIF de la communauté active du
 * propriétaire, profil non masqué), et la lecture ignore un favori devenu invisible (profil masqué, membre parti).
 */
export type FavoriteResult = "added" | "already" | "limit" | "not_found" | "self" | "disabled";

async function visibleMember(viewerId: string, targetId: string): Promise<boolean> {
  const found = await prisma.user.findFirst({
    where: { AND: [{ id: targetId }, await creationMemberUserWhere(viewerId), profileVisibilityWhere()] },
    select: { id: true },
  });
  return found !== null;
}

/** Identifiants de mes favoris encore visibles. Éteint : liste vide (l'appelant ne filtre pas). */
export async function listPoteFavoriteIds(viewerId: string): Promise<string[]> {
  if (!isPoteFavoritesEnabled()) return [];
  const rows = await prisma.poteFavorite.findMany({
    where: { ownerId: viewerId, target: { AND: [await creationMemberUserWhere(viewerId), profileVisibilityWhere()] } },
    orderBy: { createdAt: "desc" },
    take: POTE_FAVORITES_MAX,
    select: { targetId: true },
  });
  return rows.map((row) => row.targetId);
}

export interface PoteFavoriteRow {
  id: string;
  name: string;
  avatar: string | null;
}

/** Mes favoris, du plus récent au plus ancien, sans jamais révéler un profil masqué ni un autre serveur. */
export async function listPoteFavorites(viewerId: string): Promise<PoteFavoriteRow[]> {
  if (!isPoteFavoritesEnabled()) return [];
  const rows = await prisma.poteFavorite.findMany({
    where: { ownerId: viewerId, target: { AND: [await creationMemberUserWhere(viewerId), profileVisibilityWhere()] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: POTE_FAVORITES_MAX,
    select: { target: { select: { id: true, discordName: true, discordAvatar: true } } },
  });
  return rows.map((row) => ({ id: row.target.id, name: row.target.discordName, avatar: row.target.discordAvatar }));
}

/** Épingler : idempotent, plafonné, et jamais un profil masqué ou d'un autre serveur (indistinct d'un inexistant). */
export async function addPoteFavorite(viewerId: string, targetId: string): Promise<FavoriteResult> {
  if (!isPoteFavoritesEnabled()) return "disabled";
  if (viewerId === targetId) return "self";
  if (!(await visibleMember(viewerId, targetId))) return "not_found";
  const existing = await prisma.poteFavorite.findUnique({
    where: { ownerId_targetId: { ownerId: viewerId, targetId } },
    select: { id: true },
  });
  if (existing) return "already";
  const count = await prisma.poteFavorite.count({ where: { ownerId: viewerId } });
  if (count >= POTE_FAVORITES_MAX) return "limit";
  try {
    await prisma.poteFavorite.create({ data: { ownerId: viewerId, targetId } });
    return "added";
  } catch (error) {
    // Double clic simultané : l'autre requête a gagné la course, le favori existe déjà.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "already";
    throw error;
  }
}

/** Retirer un favori : idempotent, et ne touche jamais à l'amitié éventuelle. */
export async function removePoteFavorite(viewerId: string, targetId: string): Promise<boolean> {
  if (!isPoteFavoritesEnabled()) return false;
  const removed = await prisma.poteFavorite.deleteMany({ where: { ownerId: viewerId, targetId } });
  return removed.count === 1;
}
