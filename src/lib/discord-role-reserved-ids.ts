import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";
import { configuredTowerIrregularRoleId } from "@/lib/tower-irregular-discord-sync";
import { towerChampionRoleId } from "@/lib/tower-season-announce-rules";

/** Rôles réservés par identifiant : rangs et grades (E04), Irregular, champion de saison, soutien booster, équipes. */
export async function reservedSystemRoleIds(communityId: string, env: NodeJS.ProcessEnv = process.env): Promise<Set<string>> {
  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const [support, teams] = await Promise.all([
    scopedDb.boosterSupportSpace.findFirst({ where: { communityId }, select: { roleId: true } }),
    scopedDb.discordTeamSpace.findMany({ where: { communityId, roleId: { not: null } }, select: { roleId: true } }),
  ]);
  // Tout identifiant écrit dans la correspondance E04, même mal formée ou pour un autre serveur : refus par défaut.
  const rankRoles = env.DISCORD_RANK_ROLES_MAP?.match(/\d{16,20}/g) ?? [];
  return new Set(
    [configuredTowerIrregularRoleId(), towerChampionRoleId(), support?.roleId, ...teams.map((team) => team.roleId), ...rankRoles].flatMap((id) => id ?? []),
  );
}
