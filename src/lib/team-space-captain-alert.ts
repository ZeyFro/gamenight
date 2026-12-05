import { prisma } from "@/lib/prisma";
import { getScopedPrisma } from "@/lib/community-scoped-client";
import { teamSpaceLimit } from "@/lib/discord-team-spaces";
import { teamSpaceQueueEnabled } from "@/lib/discord-team-space-queue";

/**
 * Prévient le CAPITAINE, sur la page des équipes, quand son équipe n'a pas (encore) ses salons privés.
 * Deux raisons seulement, formulées sans détail technique ni nom de réglage :
 *   - « quota » : toutes les places d'espaces de la communauté sont prises ; la création est reprise automatiquement
 *     (balayage `sweepPendingTeamSpaces`) dès qu'une place se libère ;
 *   - « error » : la création n'a pas abouti après le délai de grâce ; GameNight réessaie, sinon prévenir le staff.
 * Pendant le délai de grâce qui suit la création de l'équipe, rien n'est affiché (création normale en cours).
 */
export const TEAM_SPACE_ALERT_GRACE_MS = 30 * 60_000;

export type TeamSpaceAlertReason = "quota" | "error";

export const TEAM_SPACE_ALERT_MESSAGES: Record<TeamSpaceAlertReason, string> = {
  quota:
    "Ton équipe n’a pas encore ses salons Discord privés : toutes les places d’espaces de la communauté sont prises pour le moment. Ton espace sera créé automatiquement dès qu’une place se libère, sans rien à faire de ton côté.",
  error:
    "Les salons Discord privés de ton équipe n’ont pas pu être créés pour le moment. GameNight réessaie automatiquement ; si rien n’apparaît dans les prochains jours, préviens le staff de ta communauté.",
};

export interface TeamSpaceAlertRow {
  archived: boolean;
  deletedAt: Date | null;
}

export interface TeamSpaceAlert {
  reason: TeamSpaceAlertReason;
  message: string;
}

/**
 * Décision pure : réservée au capitaine, seulement si la création d'espaces est réellement possible
 * (`enabled`), jamais quand l'équipe a déjà une ligne d'espace (même archivée : la réconciliation la restaure ;
 * supprimée : équipe dissoute, rien à créer).
 */
export function decideTeamSpaceCaptainAlert(input: {
  enabled: boolean;
  isCaptain: boolean;
  space: TeamSpaceAlertRow | null | undefined;
  quotaFull: boolean;
  teamAgeMs: number;
  graceMs?: number;
}): TeamSpaceAlert | null {
  if (!input.enabled || !input.isCaptain) return null;
  if (input.space) return null;
  const reason: TeamSpaceAlertReason | null = input.quotaFull
    ? "quota"
    : input.teamAgeMs >= (input.graceMs ?? TEAM_SPACE_ALERT_GRACE_MS)
      ? "error"
      : null;
  return reason ? { reason, message: TEAM_SPACE_ALERT_MESSAGES[reason] } : null;
}

/**
 * Alertes des équipes dont `userId` est capitaine (`captainedTeamIds`). Lecture seule via le client scopé ; vide si
 * la création d'espaces est éteinte ou si le serveur Discord de la communauté n'est pas relié.
 */
export async function loadTeamSpaceCaptainAlerts(
  userId: string,
  communityId: string,
  captainedTeamIds: string[],
  now: Date = new Date(),
  enabled: boolean = teamSpaceQueueEnabled(),
): Promise<Map<string, TeamSpaceAlert>> {
  const alerts = new Map<string, TeamSpaceAlert>();
  if (!enabled || captainedTeamIds.length === 0) return alerts;
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { status: true, communityTeamsEnabled: true, discordGuildId: true } });
  if (community?.status !== "ACTIVE" || !community.communityTeamsEnabled || !community.discordGuildId) return alerts;
  const scopedDb = await getScopedPrisma(userId);
  const [teams, spaces, used] = await Promise.all([
    scopedDb.communityTeam.findMany({ where: { communityId, id: { in: captainedTeamIds } }, select: { id: true, createdAt: true } }),
    scopedDb.discordTeamSpace.findMany({ where: { communityId, teamId: { in: captainedTeamIds } }, select: { teamId: true, archived: true, deletedAt: true } }),
    scopedDb.discordTeamSpace.count({ where: { communityId, archived: false, deletedAt: null } }),
  ]);
  const quotaFull = used >= teamSpaceLimit();
  const spaceByTeam = new Map(spaces.map((space) => [space.teamId, space]));
  for (const team of teams) {
    const alert = decideTeamSpaceCaptainAlert({
      enabled,
      isCaptain: true,
      space: spaceByTeam.get(team.id),
      quotaFull,
      teamAgeMs: now.getTime() - team.createdAt.getTime(),
    });
    if (alert) alerts.set(team.id, alert);
  }
  return alerts;
}
