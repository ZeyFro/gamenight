import type { PrismaClient } from "@prisma/client";

/**
 * Test d'intégration seulement : remplit une équipe jusqu'à `target` membres ACTIFS (comptes factices, Membership ACTIVE et ligne de
 * membre, en lots), pour atteindre la règle des 50 sans 50 appels de service. Les `discordId` commencent par `fill-<teamId>-` (suffixe aléatoire : le remplissage peut être rappelé).
 */
export async function fillTeamToSize(db: PrismaClient, communityId: string, teamId: string, target: number): Promise<void> {
  // Import tardif : ce module lit `@/lib/prisma`, que le test remplace par un mock déclaré APRÈS les imports statiques.
  const { scopedPrisma } = await import("@/lib/community-scoped-client");
  const scopedDb = scopedPrisma({ communityIds: [communityId], includesDefault: false });
  const current = await scopedDb.communityTeamMember.count({ where: { teamId } });
  const missing = target - current;
  if (missing <= 0) return;
  const stamp = `fill-${teamId}-${Math.random().toString(36).slice(2, 8)}-`;
  const rows = Array.from({ length: missing }, (_, index) => ({ discordId: `${stamp}${index}`, discordName: `fill${index}` }));
  await db.user.createMany({ data: rows });
  const users = await db.user.findMany({ where: { discordId: { startsWith: stamp } }, select: { id: true } });
  await db.membership.createMany({ data: users.map((user) => ({ userId: user.id, communityId, status: "ACTIVE" as const, joinedAt: new Date() })) });
  await scopedDb.communityTeamMember.createMany({ data: users.map((user) => ({ communityId, teamId, userId: user.id })) });
}
