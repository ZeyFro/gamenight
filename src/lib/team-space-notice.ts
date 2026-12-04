import { getScopedPrisma } from "@/lib/community-scoped-client";
import { teamSpacesEnabled } from "@/lib/discord-team-spaces";

const snowflake = /^[0-9]{16,20}$/;

export interface TeamSpaceRow {
  guildId: string;
  channelId: string;
  voiceChannelId: string | null;
  archived: boolean;
  deletedAt: Date | null;
}

export interface TeamSpaceNotice {
  textUrl: string;
  voiceUrl: string | null;
}

/**
 * Décision d'affichage (pure) de l'encart « salons Discord de l'équipe » : réservé aux membres, seulement si la
 * fonctionnalité est allumée et que l'équipe possède réellement ses salons (identifiants valides, espace ni
 * archivé ni supprimé). Un non-membre n'obtient jamais rien, donc aucun identifiant de salon ne fuit.
 */
export function decideTeamSpaceNotice(input: {
  enabled: boolean;
  isMember: boolean;
  space: TeamSpaceRow | null | undefined;
}): TeamSpaceNotice | null {
  const { enabled, isMember, space } = input;
  if (!enabled || !isMember || !space) return null;
  if (space.archived || space.deletedAt) return null;
  if (!snowflake.test(space.guildId) || !snowflake.test(space.channelId)) return null;
  const voiceOk = space.voiceChannelId !== null && snowflake.test(space.voiceChannelId);
  return {
    textUrl: `https://discord.com/channels/${space.guildId}/${space.channelId}`,
    voiceUrl: voiceOk ? `https://discord.com/channels/${space.guildId}/${space.voiceChannelId}` : null,
  };
}

/** Encarts des équipes dont `userId` est membre (lecture via le client scopé ; vide si la fonctionnalité est éteinte). */
export async function loadTeamSpaceNotices(
  userId: string,
  communityId: string,
  memberTeamIds: string[],
  enabled: boolean = teamSpacesEnabled(),
): Promise<Map<string, TeamSpaceNotice>> {
  const notices = new Map<string, TeamSpaceNotice>();
  if (!enabled || memberTeamIds.length === 0) return notices;
  const scopedDb = await getScopedPrisma(userId);
  const rows = await scopedDb.discordTeamSpace.findMany({
    where: { communityId, teamId: { in: memberTeamIds } },
    select: { teamId: true, guildId: true, channelId: true, voiceChannelId: true, archived: true, deletedAt: true },
  });
  for (const row of rows) {
    const notice = decideTeamSpaceNotice({ enabled, isMember: true, space: row });
    if (notice) notices.set(row.teamId, notice);
  }
  return notices;
}
