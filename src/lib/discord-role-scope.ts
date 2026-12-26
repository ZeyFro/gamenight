import { prisma } from "@/lib/prisma";
import { isReservedRoleName, isSensitiveRole, type GuildRoleSummary } from "@/lib/discord-guild-roles";
import { isSeparatorRole, rolesUnderGamesSeparator } from "@/lib/discord-game-roles";
import { catalogNameKey, listCatalogGameKeys } from "@/lib/discord-role-catalog";
import { reservedSystemRoleIds } from "@/lib/discord-role-reserved-ids";

/**
 * Rôles que `/role` a le droit de manier : refus par défaut. Un rôle de jeu est coché par l'administration
 * (`/admin/roles-de-jeu`), rangé sous « ━━ JEUX ━━ » ou porte le nom d'un jeu du catalogue ; il n'est jamais
 * technique, réservé par son nom ni réservé par son identifiant.
 */
export async function gameRoleFilter(guildId: string, roles: readonly GuildRoleSummary[]): Promise<(role: GuildRoleSummary) => boolean> {
  const community = await prisma.community.findFirst({
    where: { discordGuildId: guildId, status: "ACTIVE" },
    select: { id: true, gameRoleIds: true },
  });
  if (!community) return () => false;
  const [reserved, catalog] = await Promise.all([reservedSystemRoleIds(community.id), listCatalogGameKeys()]);
  const declared = new Set([...(community.gameRoleIds ?? []), ...rolesUnderGamesSeparator(roles).map((role) => role.id)]);
  return (role) =>
    !isSensitiveRole(role) &&
    !isSeparatorRole(role) &&
    !isReservedRoleName(role.name) &&
    !reserved.has(role.id) &&
    (declared.has(role.id) || catalog.has(catalogNameKey(role.name)));
}
