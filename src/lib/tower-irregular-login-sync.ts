import { prisma } from "@/lib/prisma";
import { getGuildMemberRoles } from "@/lib/discord-rest";
import { logger } from "@/lib/logger";
import {
  resolveTowerIrregularRoleId,
  syncTowerIrregularFromDiscord,
  towerIrregularDiscordSyncEnabled,
} from "@/lib/tower-irregular-discord-sync";

/**
 * C008 — synchronisation du grade de prestige depuis Discord À LA CONNEXION.
 *
 * Le cron `booster-sync` relit déjà chaque membre par lots (100 par passage,
 * budget 40 s, cadence externe toutes les 15 min environ) ; ce module couvre le
 * cas « le staff vient de donner le rôle, l'intéressé se connecte avant le
 * prochain passage ». Il ne lit QUE le rôle Irregular du membre : l'application
 * ne synchronise jamais les rôles Admin ni Modérateur et n'écrit jamais sur
 * Discord (aucun appel d'ajout/retrait de rôle). Une erreur Discord ou base ne
 * bloque jamais la connexion.
 */
export interface TowerIrregularLoginSyncDeps {
  enabled?: () => boolean;
  resolveRoleId?: (guildId: string, deadline: Date) => Promise<string | null>;
  readRoles?: (guildId: string, discordId: string, deadline: Date) => Promise<{ ok: boolean; roles?: string[]; kind?: string }>;
  sync?: typeof syncTowerIrregularFromDiscord;
  memberships?: (userId: string) => Promise<{ communityId: string; guildId: string }[]>;
}

const snowflake = /^[0-9]{16,20}$/;
const DEADLINE_MS = 5_000;

async function defaultMemberships(userId: string) {
  const rows = await prisma.membership.findMany({
    where: { userId, status: "ACTIVE", community: { discordGuildId: { not: null } } },
    select: { communityId: true, community: { select: { discordGuildId: true } } },
  });
  return rows
    .map((row) => ({ communityId: row.communityId, guildId: row.community.discordGuildId }))
    .filter((row): row is { communityId: string; guildId: string } => Boolean(row.guildId));
}

async function defaultResolveRoleId(guildId: string, deadline: Date) {
  return resolveTowerIrregularRoleId(guildId, deadline);
}

async function defaultReadRoles(guildId: string, discordId: string, deadline: Date) {
  const result = await getGuildMemberRoles({ guildId, userId: discordId, deadline });
  return result.ok ? { ok: true, roles: result.data.roles } : { ok: false, kind: result.kind };
}

/**
 * Applique le rôle Discord du membre à son grade Irregular pour chaque
 * communauté active où il est encore membre. Retourne le nombre de changements.
 */
export async function syncTowerIrregularAtLogin(
  input: { userId?: string; discordId: string; now?: Date },
  deps: TowerIrregularLoginSyncDeps = {},
): Promise<number> {
  const enabled = deps.enabled ?? towerIrregularDiscordSyncEnabled;
  if (!enabled()) return 0;
  if (!process.env.DISCORD_BOT_TOKEN?.trim() && !deps.readRoles) return 0;
  if (!snowflake.test(input.discordId)) return 0;

  const userId = input.userId ?? (await prisma.user.findUnique({ where: { discordId: input.discordId }, select: { id: true } }))?.id;
  if (!userId) return 0;

  const memberships = deps.memberships ?? defaultMemberships;
  const resolveRoleId = deps.resolveRoleId ?? defaultResolveRoleId;
  const readRoles = deps.readRoles ?? defaultReadRoles;
  const sync = deps.sync ?? syncTowerIrregularFromDiscord;
  const now = input.now ?? new Date();

  let changes = 0;
  for (const membership of await memberships(userId)) {
    try {
      const roleId = await resolveRoleId(membership.guildId, new Date(now.getTime() + DEADLINE_MS));
      if (!roleId) continue;
      const read = await readRoles(membership.guildId, input.discordId, new Date(now.getTime() + DEADLINE_MS));
      // Lecture ratée (réseau, limite Discord) : état inchangé, jamais un retrait sur doute.
      if (!read.ok || !read.roles) continue;
      const change = await sync(
        { communityId: membership.communityId, userId, hasRole: read.roles.includes(roleId) },
        now,
      );
      if (change !== "unchanged") changes += 1;
    } catch (error) {
      logger.warn("tower-irregular-login-sync", "Synchronisation du grade à la connexion ignorée.", {
        errorType: error instanceof Error ? error.name : "unknown",
      });
    }
  }
  return changes;
}
