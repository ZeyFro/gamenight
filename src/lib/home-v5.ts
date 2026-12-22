import "server-only";
import type { User } from "@prisma/client";
import type { HomeAvailability } from "@/components/app/HomeBlocks";
import { getScopedPrisma } from "@/lib/community-scoped-client";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { loadProfilePresentation } from "@/lib/profile-customization";
import { accessibleSessionWhereFor } from "@/lib/session-access";
import { levelForXp, levelProgress, titleForLevel } from "@/lib/xp";
import { getEquippedShopItems } from "@/lib/xp-shop";

/** Données propres à l'accueil V5.2 (`NEW_DESIGN_ENABLED`), en plus de celles déjà lues par la page. Lecture seule. */

export interface HomePerson { id: string; name: string; avatar: string | null; color: string }

/** Membres dispo ce soir, une seule fois chacun ; la liste a déjà été filtrée (serveur, visibilité) par `getTonightBoard`. */
export async function loadTonightPeople(viewerId: string, availability: HomeAvailability): Promise<HomePerson[]> {
  if (availability.mode !== "tonight") return [];
  const ids = [...new Set([
    ...availability.players.flatMap((group) => group.players.map((player) => player.id)),
    ...(availability.planned ?? []).map((player) => player.id),
  ])];
  if (ids.length === 0) return [];
  const scopedDb = await getScopedPrisma(viewerId);
  const users = await scopedDb.user.findMany({ where: { id: { in: ids } }, select: { id: true, discordName: true, discordAvatar: true, color: true } });
  const byId = new Map(users.map((user) => [user.id, user]));
  return ids.flatMap((id) => {
    const user = byId.get(id);
    return user ? [{ id, name: user.discordName, avatar: user.discordAvatar, color: user.color }] : [];
  });
}

export interface HomeSessionDetails { name: string | null; organizer: string; mine: boolean; participants: number }

/** Organisateur et nombre de participants (créateur compris), seulement si la soirée est visible par le membre. */
export async function loadHomeSessionDetails(userId: string, sessionId: string | null): Promise<HomeSessionDetails | null> {
  if (!sessionId) return null;
  const scopedDb = await getScopedPrisma(userId);
  const session = await scopedDb.session.findFirst({
    where: { AND: [{ id: sessionId }, await accessibleSessionWhereFor(userId)] },
    select: { name: true, createdById: true, createdBy: { select: { discordName: true } }, invites: { where: { status: "ACTIVE" }, select: { userId: true } } },
  });
  if (!session) return null;
  return {
    name: session.name,
    organizer: session.createdBy.discordName,
    mine: session.createdById === userId,
    participants: new Set([session.createdById, ...session.invites.map((invite) => invite.userId)]).size,
  };
}

/** Carte d'identité du membre connecté : pseudo, photo, bannière importée, titre, niveau et XP réels. */
export async function loadOwnIdentity(user: Pick<User, "id" | "discordName" | "discordAvatar" | "bannerUrl"> & { xpLifetime: number }) {
  const communityId = await writeCommunityIdForUser(user.id);
  const [presentation, equipped] = await Promise.all([
    loadProfilePresentation(user.id, user.id),
    communityId ? getEquippedShopItems(user.id, communityId) : null,
  ]);
  const level = levelForXp(user.xpLifetime);
  const { earned, needed, fraction } = levelProgress(user.xpLifetime);
  return {
    name: user.discordName,
    avatar: user.discordAvatar,
    bannerUrl: user.bannerUrl,
    presentation,
    title: presentation?.title?.name ?? equipped?.TITLE?.value ?? titleForLevel(level),
    level,
    xp: { earned, needed, fraction },
  };
}
export type OwnIdentity = Awaited<ReturnType<typeof loadOwnIdentity>>;
