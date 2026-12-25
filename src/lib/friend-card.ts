import { prisma } from "@/lib/prisma";
import { getPoteAccess } from "@/lib/community-isolation";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";
import { friendPairKey } from "@/lib/friends-rules";
import { FRIEND_TIERS, friendTierIndex, isFriendCardEnabled, sharedEveningDays } from "@/lib/friend-card-rules";
import { isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";

const isPaused = (env: Record<string, string | undefined> = process.env) => env.READ_ONLY_MODE === "true";

export type FriendCardData = {
  evenings: number;
  /** Jour (heure de Paris) de la dernière soirée ensemble. */
  lastDay: string | null;
  friendsSince: Date | null;
  tierIndex: number;
  /** Faux quand la personnalisation du profil est éteinte : les titres ne sont ni donnés ni annoncés. */
  titles: boolean;
};

/**
 * Carte d'amitié de `viewerId` avec `friendId`. `null` sans rien lire d'autre : carte éteinte, pas amis, profil
 * masqué, ou pas tous les deux membres actifs de la communauté affichée.
 *
 * Titres en duo : attribués ici aux DEUX membres, une seule fois (clé primaire de `ProfileEntitlement`). Un droit
 * révoqué n'est pas redonné, et rien n'est retiré ensuite. La raison enregistrée ne nomme pas l'autre.
 */
export async function loadFriendCard(viewerId: string, friendId: string, now: Date = new Date()): Promise<FriendCardData | null> {
  if (!isFriendCardEnabled() || viewerId === friendId) return null;
  if ((await getPoteAccess(viewerId, friendId)) !== "friend") return null;
  const communityId = await writeCommunityIdForUser(viewerId);
  if (!communityId) return null;
  const pair = [viewerId, friendId].sort(); // même ordre pour les deux : sinon interblocage à l'insertion des titres
  const [members, friendship] = await Promise.all([
    prisma.membership.count({ where: { communityId, userId: { in: pair }, status: "ACTIVE" } }),
    prisma.friendship.findUnique({ where: { pairKey: friendPairKey(viewerId, friendId) }, select: { status: true, respondedAt: true } }),
  ]);
  if (members !== 2 || friendship?.status !== "ACCEPTED") return null;

  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const read = async (userId: string) =>
    (await scopedDb.sessionResult.findMany({
      where: { userId },
      select: { sessionId: true, gameId: true, sessionDate: true, createdAt: true, session: { select: { date: true } } },
    })).map((row) => ({ sessionId: row.sessionId, gameId: row.gameId, at: row.sessionDate ?? row.session?.date ?? null, enteredAt: row.createdAt }));
  const days = sharedEveningDays(await read(viewerId), await read(friendId));

  const tierIndex = friendTierIndex(days.length);
  const titles = isProfileCustomizationEnabled();
  const keys = titles ? FRIEND_TIERS.slice(0, tierIndex + 1).flatMap((tier) => tier.titleId ?? []) : [];
  // Pause (READ_ONLY_MODE, #1045) : la carte se lit, les titres attendront. Lu ici sans import : src/lib/read-only.ts vient de #1045.
  if (keys.length > 0 && !isPaused()) {
    await scopedDb.profileEntitlement.createMany({
      data: pair.flatMap((userId) => keys.map((key) => ({ communityId, userId, key, source: "EARNED" as const, reason: "carte d'amitié", startsAt: now }))),
      skipDuplicates: true,
    });
  }
  return { evenings: days.length, lastDay: days.at(-1) ?? null, friendsSince: friendship.respondedAt, tierIndex, titles };
}
