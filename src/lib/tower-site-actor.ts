import { prisma } from "@/lib/prisma";

export type TowerSiteActorResult =
  | { ok: true; communityId: string; userId: string }
  | { ok: false; reason: "DISABLED" | "NOT_MEMBER" };

/** Même garde que `resolveTowerDiscordActor`, sans créer de compte ni d'adhésion : le joueur du site existe déjà. */
export async function resolveTowerSiteActor(communityId: string, userId: string): Promise<TowerSiteActorResult> {
  if (process.env.TOWER_CHALLENGES_ENABLED !== "true") return { ok: false, reason: "DISABLED" };
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { status: true, towerChallengesEnabled: true } });
  if (community?.status !== "ACTIVE" || !community.towerChallengesEnabled) return { ok: false, reason: "DISABLED" };
  const member = await prisma.membership.findUnique({ where: { communityId_userId: { communityId, userId } }, select: { status: true } });
  if (member?.status !== "ACTIVE") return { ok: false, reason: "NOT_MEMBER" };
  return { ok: true, communityId, userId };
}
