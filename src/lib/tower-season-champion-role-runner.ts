import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { scopedPrisma } from "@/lib/community-scoped-client";
import {
  addGuildMemberRole, listGuildRoles, removeGuildMemberRole, type DiscordRestFailure, type DiscordRestResult, type GuildRole,
} from "@/lib/discord-rest";
import { isSensitiveRole } from "@/lib/discord-guild-roles";
import { recordRoleCapacityAlert, ROLE_ALERT_THRESHOLD } from "@/lib/discord-role-autocreate";
import { shouldKeepChampionRole, towerChampionRoleId } from "@/lib/tower-season-announce-rules";
import type { ChampionRoleIntent } from "@/lib/tower-season-announce";

/**
 * Exécution PAR L'EXECUTOR (action `sync_champion_role`) de l'attribution ou du retrait du rôle « Champion de saison »
 * (C050, PR 2). Le rôle est créé À LA MAIN par Maxime et désigné par `TOWER_SEASON_CHAMPION_ROLE_ID` : il n'est jamais
 * créé ici. Il doit exister et n'avoir aucune permission (rôle sensible = refus définitif). Le nombre de rôles du serveur
 * est relu à chaque attribution : alerte staff (`ROLE_CAPACITY_ALERT`) dès 200 rôles sur la limite Discord de 250.
 * Idempotent : l'ajout et le retrait sont des PUT / DELETE ; un membre parti ou un compte supprimé ne bloque rien.
 */
export interface ChampionRoleApi {
  listRoles(guildId: string): Promise<DiscordRestResult<{ roles: GuildRole[] }>>;
  addRole(guildId: string, userId: string, roleId: string): Promise<DiscordRestResult<{ added: true }>>;
  removeRole(guildId: string, userId: string, roleId: string): Promise<DiscordRestResult<{ removed: true }>>;
}

export function createDiscordChampionRoleApi(deadline: Date): ChampionRoleApi {
  return {
    listRoles: guildId => listGuildRoles({ guildId, deadline }),
    addRole: (guildId, userId, roleId) => addGuildMemberRole({ guildId, userId, roleId, deadline }),
    removeRole: (guildId, userId, roleId) => removeGuildMemberRole({ guildId, userId, roleId, deadline }),
  };
}

const definitive = (message: string): DiscordRestFailure => ({ ok: false, kind: "invalid_request", message, retryable: false });
const retryable = (message: string): DiscordRestFailure => ({ ok: false, kind: "server_error", message, retryable: true });
const done = { ok: true, data: {} } as const;
const SNOWFLAKE = /^\d{16,20}$/;

export async function runChampionRoleAction(
  input: { intent: ChampionRoleIntent; awardId: string; communityId: string },
  deadline: Date,
  api: ChampionRoleApi = createDiscordChampionRoleApi(deadline),
  now: Date = new Date(),
): Promise<DiscordRestResult<Record<string, never>>> {
  const roleId = towerChampionRoleId();
  if (!roleId) return definitive("Rôle Champion de saison non configuré.");
  try {
    const community = await prisma.community.findUnique({ where: { id: input.communityId }, select: { discordGuildId: true } });
    const guildId = community?.discordGuildId;
    if (!guildId) return definitive("Serveur Discord introuvable.");
    const scopedDb = scopedPrisma({ communityIds: [input.communityId], includesDefault: false });
    const award = await scopedDb.towerSeasonAward.findFirst({
      where: { id: input.awardId, communityId: input.communityId },
      select: { userId: true, place: true, announcedAt: true, user: { select: { discordId: true } } },
    });
    if (!award || award.place !== 1 || award.announcedAt === null) return definitive("Titre de champion introuvable ou non approuvé.");
    // Compte supprimé (identifiant neutralisé) : rien à donner ni à retirer.
    if (!SNOWFLAKE.test(award.user.discordId)) return done;

    if (input.intent === "revoke") {
      const others = await scopedDb.towerSeasonAward.count({
        where: { communityId: input.communityId, userId: award.userId, place: 1, announcedAt: { not: null }, expiresAt: { gt: now }, id: { not: input.awardId } },
      });
      if (shouldKeepChampionRole(others)) return done;
      const removed = await api.removeRole(guildId, award.user.discordId, roleId);
      if (!removed.ok && removed.kind !== "not_found") return removed;
      return done;
    }

    const listed = await api.listRoles(guildId);
    if (!listed.ok) return listed;
    const role = listed.data.roles.find(candidate => candidate.id === roleId);
    if (!role) return definitive("Rôle Champion de saison absent du serveur : il doit être créé à la main.");
    if (isSensitiveRole(role)) return definitive("Rôle Champion de saison sensible (permissions) : jamais attribué.");
    if (listed.data.roles.length >= ROLE_ALERT_THRESHOLD) {
      await recordRoleCapacityAlert({ communityId: input.communityId, guildId, roleCount: listed.data.roles.length, now });
    }
    const added = await api.addRole(guildId, award.user.discordId, roleId);
    if (!added.ok && added.kind !== "not_found") return added;
    return done;
  } catch (error) {
    logger.warn("tower:role-champion", "Rôle Champion de saison non synchronisé.", { errorType: error instanceof Error ? error.name : "unknown" });
    return retryable("Rôle Champion de saison non synchronisé.");
  }
}
