import { scopedPrismaForCommunityId } from "@/lib/community-scoped-client";
import { queryKey } from "@/lib/discord-guild-roles";
import { prisma } from "@/lib/prisma";

/** Rôles que `/role` a lui-même créés sur ce serveur. */
export async function createdGameRoleIds(communityId: string, guildId: string): Promise<string[]> {
  const scopedDb = await scopedPrismaForCommunityId(communityId);
  const rows = await scopedDb.discordRoleRequest.findMany({
    where: { communityId, guildId, roleId: { not: null } },
    select: { roleId: true },
  });
  return rows.flatMap((row) => row.roleId ?? []);
}

/** Garde trace d'un rôle créé directement par la commande, pour qu'il reste dans la portée. */
export async function recordCreatedGameRole(input: { guildId: string; discordId: string; name: string; roleId: string }): Promise<void> {
  const community = await prisma.community.findFirst({
    where: { discordGuildId: input.guildId, status: "ACTIVE" },
    select: { id: true },
  });
  if (!community) return;
  const scopedDb = await scopedPrismaForCommunityId(community.id);
  const nameKey = queryKey(input.name);
  const data = {
    name: input.name,
    requesterDiscordId: input.discordId,
    status: "CREATED" as const,
    roleId: input.roleId,
    failureReason: null,
    completedAt: new Date(),
  };
  // INSERT ... ON CONFLICT DO NOTHING est atomique, contrairement à un upsert
  // Prisma non natif (le client scopé ajoute un filtre de communauté).
  const inserted = await scopedDb.discordRoleRequest.createMany({
    data: [{ ...data, communityId: community.id, guildId: input.guildId, nameKey }],
    skipDuplicates: true,
  });
  if (inserted.count === 0) {
    await scopedDb.discordRoleRequest.update({
      where: { guildId_nameKey: { guildId: input.guildId, nameKey } },
      data,
    });
  }
}
