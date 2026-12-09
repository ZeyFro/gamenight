import { prisma } from "@/lib/prisma";
import { creationMemberUserWhere, resolveActiveCommunityId } from "@/lib/community-isolation";
import { getScopedPrisma } from "@/lib/community-scoped-client";
import { profileVisibilityWhere } from "@/lib/profile-visibility";
import { isFriendsEnabled } from "@/lib/friends-rules";

export type SessionAudienceCandidate = {
  id: string;
  discordName: string;
  discordAvatar: string | null;
  color: string;
  tagIds: string[];
  isFriend: boolean;
  isTeammate: boolean;
};

/**
 * Candidates affichables pour les invitations et les notifications d'une
 * soirée. Le périmètre communauté et la visibilité du profil sont appliqués
 * dans la requête avant de lire les noms, avatars et tags.
 */
export async function listSessionAudienceCandidates(userId: string): Promise<SessionAudienceCandidate[]> {
  const [users, communityId] = await Promise.all([
    prisma.user.findMany({
      where: { AND: [{ id: { not: userId } }, await creationMemberUserWhere(userId), profileVisibilityWhere()] },
      select: {
        id: true,
        discordName: true,
        discordAvatar: true,
        color: true,
        userTags: { select: { tagId: true } },
      },
      orderBy: { discordName: "asc" },
    }),
    resolveActiveCommunityId(userId),
  ]);
  if (!users.length) return [];

  const ids = users.map(({ id }) => id);
  const scopedDb = communityId ? await getScopedPrisma(userId) : null;
  const [friendRows, teamRows] = await Promise.all([
    isFriendsEnabled() ? prisma.friendship.findMany({
      where: { status: "ACCEPTED", OR: [{ requesterId: userId, addresseeId: { in: ids } }, { addresseeId: userId, requesterId: { in: ids } }] },
      select: { requesterId: true, addresseeId: true },
    }) : Promise.resolve([]),
    communityId && scopedDb ? scopedDb.communityTeamMember.findMany({
      where: {
        userId: { in: ids },
        communityId,
        team: { communityId, community: { status: "ACTIVE", communityTeamsEnabled: true }, members: { some: { userId, communityId } } },
        user: { memberships: { some: { communityId, status: "ACTIVE" } } },
      },
      select: { userId: true },
    }) : Promise.resolve([]),
  ]);
  const friends = new Set(friendRows.map((row) => row.requesterId === userId ? row.addresseeId : row.requesterId));
  const teammates = new Set(teamRows.map(({ userId: id }) => id));
  return users.map((user) => ({
    ...user,
    tagIds: user.userTags.map(({ tagId }) => tagId),
    isFriend: friends.has(user.id),
    isTeammate: teammates.has(user.id),
  }));
}

/** Revalide en base chaque destinataire avant une invitation ou un avis. */
export async function resolveSessionAudienceIds(userId: string, requestedIds: string[]): Promise<string[]> {
  const ids = [...new Set(requestedIds)];
  if (!ids.length) return [];
  const eligibleRows = await prisma.user.findMany({
    where: { AND: [{ id: { in: ids } }, await creationMemberUserWhere(userId), profileVisibilityWhere()] },
    select: { id: true },
  });
  const eligible = new Set(eligibleRows.map(({ id }) => id));
  return ids.filter((id) => eligible.has(id));
}

