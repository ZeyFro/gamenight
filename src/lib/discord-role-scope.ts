import { prisma } from "@/lib/prisma";
import { isReservedRoleName, isSensitiveRole, type GuildRoleSummary } from "@/lib/discord-guild-roles";
import { isSeparatorRole, rolesUnderGamesSeparator } from "@/lib/discord-game-roles";
import { createdGameRoleIds } from "@/lib/discord-role-created";
import { reservedSystemRoleIds } from "@/lib/discord-role-reserved-ids";

/**
 * Rôles que `/role` a le droit de manier : refus par défaut. Un rôle de jeu est coché par l'administration
 * (`/admin/roles-de-jeu`), rangé sous « ━━ JEUX ━━ » ou créé par `/role` lui-même ; il n'est jamais
 * technique, réservé par son nom ni réservé par son identifiant.
 */
export async function gameRoleFilter(guildId: string, roles: readonly GuildRoleSummary[]): Promise<(role: GuildRoleSummary) => boolean> {
  const community = await prisma.community.findFirst({
    where: { discordGuildId: guildId, status: "ACTIVE" },
    select: { id: true, gameRoleIds: true },
  });
  if (!community) return () => false;
  const [reserved, created] = await Promise.all([reservedSystemRoleIds(community.id), createdGameRoleIds(community.id, guildId)]);
  const declared = new Set([
    ...(community.gameRoleIds ?? []),
    ...rolesUnderGamesSeparator(roles).map((role) => role.id),
    ...created,
  ]);
  return (role) =>
    !isSensitiveRole(role) &&
    !isSeparatorRole(role) &&
    !isReservedRoleName(role.name) &&
    !reserved.has(role.id) &&
    declared.has(role.id);
}
