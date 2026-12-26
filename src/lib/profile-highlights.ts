import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { scopedPrismaForCommunityId, scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { canViewPote } from "@/lib/community-isolation";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { validateShowcaseSize } from "@/lib/profile-cosmetics";
import { parseStatus, type StatusError } from "@/lib/profile-highlights-rules";
import { isV6Enabled } from "@/lib/v6";
import { badgeLabel } from "@/lib/visible-labels";

/**
 * Salle des trophées et statut du moment (V05). Toute lecture passe par `canViewPote` (profil masqué, autre serveur, non-ami : rien),
 * toute écriture par un membre ACTIF sous verrou de sa ligne. Éteint, aucune requête.
 */

/** ÉTEINT par défaut ; écrans V6 uniquement, donc sans effet tant que la V6 est éteinte. */
export function isProfileHighlightsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PROFILE_HIGHLIGHTS_ENABLED === "true" && isV6Enabled(env);
}

/** Serveur affiché au spectateur, seulement s'il peut voir ce profil et que son propriétaire y est membre actif. */
async function visibleCommunity(viewerId: string, ownerId: string): Promise<string | null> {
  if (!isProfileHighlightsEnabled() || !(await canViewPote(viewerId, ownerId))) return null;
  const communityId = await writeCommunityIdForUser(viewerId);
  if (!communityId) return null;
  const member = await prisma.membership.findFirst({ where: { communityId, userId: ownerId, status: "ACTIVE" }, select: { userId: true } });
  return member ? communityId : null;
}

export async function readProfileStatus(viewerId: string, ownerId: string, now: Date = new Date()) {
  const communityId = await visibleCommunity(viewerId, ownerId);
  if (!communityId) return null;
  const scopedDb = await scopedPrismaForCommunityId(communityId);
  return scopedDb.profileStatus.findFirst({ where: { communityId, userId: ownerId, expiresAt: { gt: now } }, select: { text: true, expiresAt: true } });
}

export type Trophy = { id: string; name: string; icon: string; description: string; unlockedAt: Date; featured: boolean };
export type TrophyRoom = { badges: Trophy[]; awards: { id: string; name: string; icon: string; count: number }[] };

/** Tout ce que le membre a obtenu dans ce serveur ; les badges mis en avant (vitrine) passent devant. */
export async function loadTrophyRoom(viewerId: string, ownerId: string): Promise<TrophyRoom | null> {
  const communityId = await visibleCommunity(viewerId, ownerId);
  if (!communityId) return null;
  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const [unlocked, customization, superlatives] = await Promise.all([
    scopedDb.userBadge.findMany({
      where: { communityId, userId: ownerId },
      orderBy: [{ unlockedAt: "desc" }, { id: "asc" }],
      select: { unlockedAt: true, badge: { select: { id: true, name: true, icon: true, description: true } } },
    }),
    scopedDb.profileCustomization.findUnique({ where: { communityId_userId: { communityId, userId: ownerId } }, select: { showcaseBadgeIds: true } }),
    scopedDb.superlativeAward.findMany({ where: { winnerUserId: ownerId }, orderBy: { createdAt: "desc" }, select: { category: { select: { id: true, name: true, icon: true } } } }),
  ]);
  const featured = customization?.showcaseBadgeIds ?? [];
  const rank = (id: string) => (featured.includes(id) ? featured.indexOf(id) : featured.length);
  const awards = new Map<string, TrophyRoom["awards"][number]>();
  for (const { category } of superlatives) {
    const row = awards.get(category.id) ?? { ...category, count: 0 };
    row.count += 1;
    awards.set(category.id, row);
  }
  return {
    badges: unlocked
      .map(({ unlockedAt, badge }) => ({ ...badge, name: badgeLabel(badge.name), unlockedAt, featured: featured.includes(badge.id) }))
      .sort((a, b) => rank(a.id) - rank(b.id)),
    awards: [...awards.values()].sort((a, b) => b.count - a.count),
  };
}

async function asMember<T>(userId: string, work: (scopedDb: Prisma.TransactionClient, communityId: string) => Promise<T>): Promise<T | "disabled" | "not_member"> {
  if (!isProfileHighlightsEnabled()) return "disabled";
  const communityId = await writeCommunityIdForUser(userId);
  if (!communityId) return "not_member";
  return prisma.$transaction(async (tx) => {
    // Le verrou de la ligne d'appartenance met en file deux enregistrements simultanés et empêche un départ entre temps.
    const [membership] = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM "Membership" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;
    if (membership?.status !== "ACTIVE") return "not_member";
    return work(scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false }), communityId);
  });
}

export async function saveProfileStatus(userId: string, text: unknown, duration: unknown, now: Date = new Date()): Promise<"saved" | "disabled" | "not_member" | StatusError> {
  const parsed = parseStatus(text, duration, now);
  return asMember(userId, async (scopedDb, communityId) => {
    if (typeof parsed === "string") return parsed;
    await scopedDb.profileStatus.upsert({ where: { communityId_userId: { communityId, userId } }, create: { communityId, userId, ...parsed }, update: parsed });
    return "saved" as const;
  });
}

export async function clearProfileStatus(userId: string): Promise<"cleared" | "disabled" | "not_member"> {
  return asMember(userId, async (scopedDb, communityId) => {
    await scopedDb.profileStatus.deleteMany({ where: { communityId, userId } });
    return "cleared" as const;
  });
}

/** Badges en vedette : la vitrine existante (`ProfileCustomization.showcaseBadgeIds`), mêmes règles (aucun ou 3 à 6, débloqués). */
export async function saveFeaturedBadges(userId: string, ids: string[]): Promise<"saved" | "disabled" | "not_member" | "too_few" | "too_many" | "invalid"> {
  return asMember(userId, async (scopedDb, communityId) => {
    const size = validateShowcaseSize(ids);
    if (size === "too_few" || size === "too_many") return size;
    // Un caractère nul ferait échouer la requête (erreur 500) au lieu d'un refus.
    if (size === "duplicate" || ids.some((id) => id.includes("\0"))) return "invalid" as const;
    const owned = await scopedDb.userBadge.count({ where: { communityId, userId, badgeId: { in: ids } } });
    if (owned !== ids.length) return "invalid" as const;
    await scopedDb.profileCustomization.upsert({
      where: { communityId_userId: { communityId, userId } },
      create: { communityId, userId, showcaseBadgeIds: ids },
      update: { showcaseBadgeIds: ids },
    });
    return "saved" as const;
  });
}
