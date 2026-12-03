import { prisma } from "@/lib/prisma";
import { getSetupGuild } from "@/lib/discord-rest";
import { logger } from "@/lib/logger";

/**
 * A07 (constat du 03/12/2026) — l'icône Discord du serveur n'était jamais relue : `Community.iconHash` n'est
 * rempli qu'au provisionnement (`provisionCommunityFromGuild`, déclenché par le webhook d'ajout du bot ou par
 * le cron `community-guild-sync`, tous deux derrière `COMMUNITY_AUTO_CREATE_ENABLED=false`). La communauté
 * historique, créée avant ce champ, gardait donc `iconHash = null` et l'en-tête affichait l'initiale « T »
 * pour toujours.
 *
 * Ce rattrapage profite du cron horaire `refresh-discord-profiles`, qui parle déjà à Discord (aucun nouveau
 * service, aucun nouveau cron) : un `GET /guilds/{id}` par communauté active, et une écriture SEULEMENT si le
 * nom ou l'icône a changé. Une lecture en échec n'écrit rien et ne fait pas échouer le cron.
 */
export const GUILD_IDENTITY_MAX = 25;

export interface GuildIdentitySummary {
  checked: number;
  updated: number;
  failed: number;
}

export async function refreshCommunityGuildIdentities(input: { deadline: Date }): Promise<GuildIdentitySummary> {
  const summary: GuildIdentitySummary = { checked: 0, updated: 0, failed: 0 };
  const communities = await prisma.community.findMany({
    where: { status: "ACTIVE", discordGuildId: { not: null } },
    select: { id: true, name: true, iconHash: true, discordGuildId: true },
    orderBy: { id: "asc" },
    take: GUILD_IDENTITY_MAX,
  });

  for (const community of communities) {
    if (Date.now() >= input.deadline.getTime()) break;
    const guildId = community.discordGuildId as string;
    const guild = await getSetupGuild({ guildId, deadline: input.deadline });
    summary.checked++;
    if (!guild.ok) {
      summary.failed++;
      logger.warn("community-guild-identity", "Lecture du serveur Discord impossible.", {
        communityId: community.id, reason: guild.kind,
      });
      continue;
    }
    const iconHash = guild.data.icon ?? null;
    if (guild.data.name === community.name && iconHash === community.iconHash) continue;
    await prisma.community.update({
      where: { id: community.id },
      data: { name: guild.data.name, iconHash },
    });
    summary.updated++;
  }

  return summary;
}
