import { reservedSystemRoleIds } from "@/lib/discord-role-reserved-ids";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { checkSharedRateLimit } from "@/lib/shared-rate-limit";
import { RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import {
  addGuildMemberRole,
  getGuildMemberRoles,
  getSetupBot,
  listGuildRoles,
  removeGuildMemberRole,
  type DiscordRestFailure,
} from "@/lib/discord-rest";
import {
  assignableByBot,
  isReservedRoleName,
  isSensitiveRole,
  normalizeRoleKey,
  topRolePosition,
  type GuildRoleSummary,
} from "@/lib/discord-guild-roles";

/**
 * Rôles de jeu choisis depuis GameNight (`/profil/roles`), à la place des réactions YAGPDB.
 *
 * Réutilise la définition de « rôle sensible » de la commande `/role` (`discord-guild-roles.ts`), la lecture des
 * rôles du serveur et l'ajout / retrait d'un rôle de membre (`discord-rest.ts`), et le même interrupteur
 * `DISCORD_ROLE_COMMAND_ENABLED` (exactement `true`).
 *
 * Sécurité (aucune élévation de droits) :
 * - liste blanche STRICTE recalculée à chaque lecture ET à chaque enregistrement, jamais lue du client : un rôle
 *   n'est proposable que s'il est sans AUCUNE permission, non géré, sous le rôle du bot, ni staff / prestige /
 *   booster / bot / séparateur ;
 * - jamais de création de rôle ; seuls les rôles dont l'état a changé sont touchés, les autres rôles du membre
 *   ne sont jamais lus pour être modifiés ;
 * - l'identité est celle de la session (le module reçoit un `userId` déjà authentifié par l'action serveur).
 */

export function gameRolesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.DISCORD_ROLE_COMMAND_ENABLED === "true";
}

/** Rôles de prestige, boosters, @everyone : jamais des rôles de jeu même sans permission. */
const EXTRA_RESERVED_NAME = /\b(prestige|booster|boosters|boost|nitro|everyone|here)\b/;

const MAX_ROLE_IDS = 60;
const SNOWFLAKE = /^\d{16,20}$/;
const SEPARATOR_DECORATION = /[━─═—–=~]{2,}/;

/** Séparateur de la liste des rôles (« ━━ JEUX ━━ ») : un nom décoré, sans valeur de rôle. */
export function isSeparatorRole(role: GuildRoleSummary): boolean {
  return SEPARATOR_DECORATION.test(role.name);
}

/** Rôle sans permission, non géré, non sensible, ni séparateur ni prestige/booster : seul candidat possible. */
export function isProposableGameRole(role: GuildRoleSummary): boolean {
  if (!/^\d+$/.test(role.permissions) || BigInt(role.permissions) !== BigInt(0)) return false;
  if (isSensitiveRole(role) || isSeparatorRole(role) || isReservedRoleName(role.name)) return false;
  if (EXTRA_RESERVED_NAME.test(normalizeRoleKey(role.name))) return false;
  return role.name.trim().length > 0;
}

/**
 * Repli « comme /role » : les rôles posés sous le séparateur « ━━ JEUX ━━ » jusqu'au séparateur suivant
 * (Discord classe les rôles du plus haut au plus bas : « sous » = position inférieure).
 */
export function rolesUnderGamesSeparator(roles: readonly GuildRoleSummary[]): GuildRoleSummary[] {
  const separator = roles.find((role) => isSeparatorRole(role) && normalizeRoleKey(role.name) === "jeux");
  if (!separator) return [];
  const below = roles.filter((role) => role.position < separator.position).sort((a, b) => b.position - a.position);
  const nextSeparator = below.find(isSeparatorRole);
  return below.filter((role) => !nextSeparator || role.position > nextSeparator.position);
}

/**
 * Liste blanche courante. Liste configurée non vide = SEULS ces rôles (s'ils existent et restent proposables) ;
 * sinon repli sur le séparateur. Dans les deux cas le filtre de sécurité s'applique.
 */
export function computeGameRoleWhitelist(roles: readonly GuildRoleSummary[], configuredIds: readonly string[]): GuildRoleSummary[] {
  const candidates = configuredIds.length > 0 ? roles.filter((role) => configuredIds.includes(role.id)) : rolesUnderGamesSeparator(roles);
  return candidates.filter(isProposableGameRole).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Rôles que l'administration peut cocher : tous les rôles existants sans permission et non gérés. */
export function adminSelectableRoles(roles: readonly GuildRoleSummary[]): GuildRoleSummary[] {
  return roles.filter(isProposableGameRole).sort((a, b) => b.position - a.position);
}

export function describeGameRoleFailure(failure: DiscordRestFailure): string {
  switch (failure.kind) {
    case "auth_or_permission":
      return "Le bot n’a pas la permission de gérer ce rôle (hiérarchie des rôles) : demande à un administrateur de corriger.";
    case "rate_limited":
      return "Discord limite les demandes de rôle pendant quelques secondes. Réessaie dans un instant.";
    case "not_configured":
      return "Le bot Discord n’est pas configuré pour le moment.";
    case "not_found":
      return "Ce serveur, ce membre ou ce rôle est introuvable sur Discord.";
    case "network_uncertain":
      return "Discord n’a pas confirmé cette action. Vérifie tes rôles avant de réessayer.";
    default:
      return "Discord a refusé cette action de rôle. Réessaie plus tard.";
  }
}

export interface GameRoleContext {
  communityId: string;
  guildId: string;
  discordId: string;
  configuredIds: string[];
}

/** Communauté de l'utilisateur dont les rôles sont gérés : Membership ACTIVE dans une communauté ACTIVE avec serveur Discord. */
export async function resolveGameRoleContext(userId: string): Promise<GameRoleContext | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      discordId: true,
      memberships: {
        where: { status: "ACTIVE", community: { status: "ACTIVE", discordGuildId: { not: null } } },
        orderBy: { joinedAt: "asc" },
        select: { community: { select: { id: true, slug: true, discordGuildId: true, gameRoleIds: true } } },
      },
    },
  });
  if (!user) return null;
  const communities = user.memberships.map((membership) => membership.community);
  const chosen = communities.find((community) => community.slug === "default") ?? communities[0];
  if (!chosen?.discordGuildId) return null;
  return { communityId: chosen.id, guildId: chosen.discordGuildId, discordId: user.discordId, configuredIds: chosen.gameRoleIds ?? [] };
}

function deadline() {
  return new Date(Date.now() + 8_000);
}

/** Rôles du serveur pour la page d’administration (lecture seule). */
export async function listGuildRolesForAdmin(guildId: string) {
  return listGuildRoles({ guildId, deadline: deadline() });
}

/** Revérifie des identifiants choisis par l’administration contre les rôles RÉELS du serveur : tous doivent exister et rester proposables. */
export async function checkAdminGameRoleIds(guildId: string, ids: readonly string[]): Promise<"ok" | "discord" | "refused"> {
  const listed = await listGuildRoles({ guildId, deadline: deadline() });
  if (!listed.ok) return "discord";
  const selectable = new Set(adminSelectableRoles(listed.data.roles).map((role) => role.id));
  return ids.every((id) => selectable.has(id)) ? "ok" : "refused";
}

export interface GameRoleRow {
  id: string;
  name: string;
  owned: boolean;
  /** Le bot est-il au-dessus du rôle ? Sinon la case est affichée mais désactivée. */
  assignable: boolean;
}

export type GameRolesView =
  | { status: "disabled" }
  | { status: "no_community" }
  | { status: "unavailable"; message: string }
  | { status: "ready"; rows: GameRoleRow[]; usesSeparator: boolean };

/** État affiché : les rôles proposés, cochés si le membre les a RÉELLEMENT sur Discord. */
export async function loadGameRolesView(userId: string): Promise<GameRolesView> {
  if (!gameRolesEnabled()) return { status: "disabled" };
  const context = await resolveGameRoleContext(userId);
  if (!context) return { status: "no_community" };
  const listed = await listGuildRoles({ guildId: context.guildId, deadline: deadline() });
  if (!listed.ok) return { status: "unavailable", message: describeGameRoleFailure(listed) };
  const member = await getGuildMemberRoles({ guildId: context.guildId, userId: context.discordId, deadline: deadline() });
  if (!member.ok) {
    return {
      status: "unavailable",
      message: member.kind === "not_found" ? "Ton compte n’a pas été trouvé sur le serveur Discord : rejoins-le puis reviens ici." : describeGameRoleFailure(member),
    };
  }
  const bot = await getSetupBot({ guildId: context.guildId, deadline: deadline() });
  if (!bot.ok) return { status: "unavailable", message: describeGameRoleFailure(bot) };
  const botTop = topRolePosition(listed.data.roles, bot.data.roles);
  const owned = new Set(member.data.roles);
  const reserved = await reservedSystemRoleIds(context.communityId);
  const rows = computeGameRoleWhitelist(listed.data.roles, context.configuredIds).filter((role) => !reserved.has(role.id)).map((role) => ({
    id: role.id,
    name: role.name,
    owned: owned.has(role.id),
    assignable: assignableByBot(role, botTop),
  }));
  return { status: "ready", rows, usesSeparator: context.configuredIds.length === 0 };
}

export type GameRoleOutcome = "added" | "removed" | "unchanged" | "refused" | "error";
export interface GameRoleResult {
  roleId: string;
  name: string;
  outcome: GameRoleOutcome;
  message: string;
}

export type SaveGameRolesResult =
  | { ok: false; error: string }
  | { ok: true; results: GameRoleResult[] };

/**
 * Applique l'état demandé. `listedIds` = rôles affichés par la page, `checkedIds` = ceux cochés. Seuls les rôles
 * dont l'état diffère de Discord sont modifiés. Un identifiant hors liste blanche est refusé SANS appel Discord.
 * Les erreurs sont rendues rôle par rôle sans bloquer les autres.
 */
export async function applyGameRoleChoices(input: {
  userId: string;
  listedIds: readonly string[];
  checkedIds: readonly string[];
}): Promise<SaveGameRolesResult> {
  if (!gameRolesEnabled()) return { ok: false, error: "Le choix des rôles de jeu n’est pas ouvert pour le moment." };
  const listed = [...new Set(input.listedIds)];
  const checked = new Set(input.checkedIds);
  const ids = [...new Set([...listed, ...checked])];
  if (ids.length === 0 || ids.length > MAX_ROLE_IDS || ids.some((id) => !SNOWFLAKE.test(id))) {
    return { ok: false, error: "Demande invalide : recharge la page." };
  }
  const context = await resolveGameRoleContext(input.userId);
  if (!context) return { ok: false, error: "Tu dois être membre actif d’une communauté GameNight reliée à Discord." };
  if (!(await checkSharedRateLimit(input.userId, "gameRoles", { limit: 10, windowMs: 60_000 }))) {
    return { ok: false, error: RATE_LIMIT_MESSAGE };
  }

  const roles = await listGuildRoles({ guildId: context.guildId, deadline: deadline() });
  if (!roles.ok) return { ok: false, error: describeGameRoleFailure(roles) };
  const member = await getGuildMemberRoles({ guildId: context.guildId, userId: context.discordId, deadline: deadline() });
  if (!member.ok) return { ok: false, error: describeGameRoleFailure(member) };
  const bot = await getSetupBot({ guildId: context.guildId, deadline: deadline() });
  if (!bot.ok) return { ok: false, error: describeGameRoleFailure(bot) };

  const botTop = topRolePosition(roles.data.roles, bot.data.roles);
  const reserved = await reservedSystemRoleIds(context.communityId);
  const whitelist = new Map(computeGameRoleWhitelist(roles.data.roles, context.configuredIds).filter((role) => !reserved.has(role.id)).map((role) => [role.id, role]));
  const owned = new Set(member.data.roles);
  const results: GameRoleResult[] = [];

  for (const id of ids) {
    const role = whitelist.get(id);
    if (!role) {
      results.push({ roleId: id, name: "Rôle", outcome: "refused", message: "Ce rôle n’est pas proposé : rien n’a été modifié." });
      continue;
    }
    const wanted = checked.has(id);
    if (wanted === owned.has(id)) {
      results.push({ roleId: id, name: role.name, outcome: "unchanged", message: `Rôle ${role.name} : aucun changement.` });
      continue;
    }
    if (!assignableByBot(role, botTop)) {
      results.push({
        roleId: id,
        name: role.name,
        outcome: "error",
        message: `Rôle ${role.name} : le bot est en dessous de ce rôle, un administrateur doit corriger la hiérarchie.`,
      });
      continue;
    }
    const done = wanted
      ? await addGuildMemberRole({ guildId: context.guildId, userId: context.discordId, roleId: id, deadline: deadline() })
      : await removeGuildMemberRole({ guildId: context.guildId, userId: context.discordId, roleId: id, deadline: deadline() });
    if (!done.ok) {
      results.push({ roleId: id, name: role.name, outcome: "error", message: `Rôle ${role.name} : ${describeGameRoleFailure(done)}` });
      continue;
    }
    results.push({
      roleId: id,
      name: role.name,
      outcome: wanted ? "added" : "removed",
      message: wanted ? `Rôle ${role.name} ajouté sur Discord.` : `Rôle ${role.name} retiré sur Discord.`,
    });
  }

  // Journal : identifiants et compteurs seulement, jamais de contenu saisi.
  logger.info("discord-game-roles", "Rôles de jeu enregistrés.", {
    communityId: context.communityId,
    added: results.filter((result) => result.outcome === "added").length,
    removed: results.filter((result) => result.outcome === "removed").length,
    refused: results.filter((result) => result.outcome === "refused").length,
    errors: results.filter((result) => result.outcome === "error").length,
  });
  return { ok: true, results };
}
