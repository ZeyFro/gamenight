import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";
import { configuredTowerIrregularRoleId } from "@/lib/tower-irregular-discord-sync";
import { towerChampionRoleId } from "@/lib/tower-season-announce-rules";

/** Rôles réservés par identifiant : Irregular, champion de saison, soutien booster et espaces d'équipe. */
export async function reservedSystemRoleIds(communityId: string): Promise<Set<string>> {
  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const [support, teams] = await Promise.all([
    scopedDb.boosterSupportSpace.findFirst({ where: { communityId }, select: { roleId: true } }),
    scopedDb.discordTeamSpace.findMany({ where: { communityId, roleId: { not: null } }, select: { roleId: true } }),
  ]);
  return new Set(
    [configuredTowerIrregularRoleId(), towerChampionRoleId(), support?.roleId, ...teams.map((team) => team.roleId)].flatMap((id) => id ?? []),
  );
}
