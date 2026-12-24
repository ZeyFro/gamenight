import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { scopedPrisma } from "@/lib/community-scoped-client";
import { normalizeRoleKey } from "@/lib/discord-guild-roles";
import {
  adoptionCandidates, inspectRankRoles, isOwned, needsSync, readRankRolesConfig, planMember, planRollback, rankRolesEnabled, rankRolesMode,
  type GuildInspection, type MemberStanding, type RankRolesConfig, type RoleTrace,
} from "@/lib/discord-rank-roles-rules";
import { getGuildMemberRoles, getSetupBot, listGuildRoles, listSetupChannels, type GuildRole } from "@/lib/discord-rest";
import { createNotificationEvent, enqueueDelivery } from "@/lib/notification-delivery";
import type { DeliveryResolver } from "@/lib/notification-executor";
import { getScoreboard } from "@/lib/scoreboard";
import { TOWER_ALL_GENRES_ROLE_ID, TOWER_GENRE_ROLE_IDS } from "@/lib/tower-genre-roles";
import { configuredTowerIrregularRoleId, TOWER_IRREGULAR_ROLE_NAME } from "@/lib/tower-irregular-discord-sync";
import { towerChampionRoleId } from "@/lib/tower-season-announce-rules";

/**
 * E04 — lectures, aperçu et mise en file (docs/ROLES_DISCORD_E04.md). Aucune écriture Discord ici : elles passent par la file
 * (ADMIN / DISCORD_RANK_ROLE_SYNC) puis `runRankRoleAction`, et seulement si `DISCORD_RANK_ROLES_MODE` le permet.
 */
export const RANK_ROLE_EVENT = "DISCORD_RANK_ROLE_SYNC";
/** Journal par membre et par rôle (`SensitiveOperationLog`, jamais purgé) : la preuve de ce que GameNight a posé, base du retour arrière. */
export const RANK_ROLE_TRACE_ACTION = "discord.rank_role_member";
export const RANK_ROLE_LOT = 25;
const CRON_LIMIT = 100;
const BUCKET_MS = 10 * 60_000;
const PREVIEW_BUDGET_MS = 20_000;
const PARALLEL_READS = 5;
const SNOWFLAKE = /^\d{16,20}$/;

export type RankRoleIntent = "sync" | "rollback";
export type RankRoleTarget = { userId: string; discordId: string; name: string; standing: MemberStanding | null; traces: ReadonlyMap<string, RoleTrace> };

export async function readRankRoleTraces(communityId: string, userId?: string): Promise<Map<string, Map<string, RoleTrace>>> {
  const rows = await prisma.$queryRaw<{ target: string; outcome: RoleTrace }[]>`
    SELECT DISTINCT ON (target) target, outcome FROM "SensitiveOperationLog"
    WHERE action = ${RANK_ROLE_TRACE_ACTION} AND "communityRef" = ${communityId}
      AND (${userId ?? null}::text IS NULL OR split_part(target, ':', 1) = ${userId ?? null}::text)
    ORDER BY target, "createdAt" DESC, id DESC
  `;
  const traces = new Map<string, Map<string, RoleTrace>>();
  for (const row of rows) {
    const [owner, roleId] = row.target.split(":");
    if (!traces.has(owner)) traces.set(owner, new Map());
    traces.get(owner)!.set(roleId, row.outcome);
  }
  return traces;
}

/**
 * Membres actifs et leur rang / grade (même calcul que le classement), plus les anciens membres qui portent encore un rôle
 * posé par GameNight (`standing: null`). `unreachable` : comptes supprimés, dont l'identifiant Discord est effacé.
 */
export async function loadRankRoleTargets(communityId: string): Promise<{ targets: RankRoleTarget[]; unreachable: number }> {
  const [board, traces] = await Promise.all([getScoreboard("global", { communityId }), readRankRoleTraces(communityId)]);
  const standings = new Map(board.map((entry) => [entry.userId, { rang: entry.towerRank, grade: entry.rank.name }]));
  const former = [...traces].filter(([userId, roles]) => !standings.has(userId) && [...roles.values()].some(isOwned)).map(([userId]) => userId);
  const users = await prisma.user.findMany({
    where: { id: { in: [...standings.keys(), ...former] } }, orderBy: { id: "asc" }, select: { id: true, discordId: true, discordName: true },
  });
  const targets = users.filter((user) => SNOWFLAKE.test(user.discordId)).map((user) => ({
    userId: user.id, discordId: user.discordId, name: user.discordName, standing: standings.get(user.id) ?? null, traces: traces.get(user.id) ?? new Map<string, RoleTrace>(),
  }));
  const reachable = new Set(targets.map((target) => target.userId));
  return { targets, unreachable: former.filter((userId) => !reachable.has(userId)).length };
}

/** Serveur Discord d'une communauté ACTIVE, ou `null`. */
export async function rankRoleGuild(communityId: string): Promise<string | null> {
  const community = await prisma.community.findFirst({ where: { id: communityId, status: "ACTIVE" }, select: { discordGuildId: true } });
  return community?.discordGuildId && SNOWFLAKE.test(community.discordGuildId) ? community.discordGuildId : null;
}

/** Rôles qui servent déjà ailleurs : les donner selon le rang changerait autre chose (grade Irregular, espaces, défis…). */
export async function reservedRoleIds(communityId: string, roles: readonly GuildRole[]): Promise<Set<string>> {
  const scopedDb = scopedPrisma({ communityIds: [communityId], includesDefault: false });
  const [community, support, teams] = await Promise.all([
    prisma.community.findUnique({ where: { id: communityId }, select: { gameRoleIds: true } }),
    scopedDb.boosterSupportSpace.findFirst({ where: { communityId }, select: { roleId: true } }),
    scopedDb.discordTeamSpace.findMany({ where: { communityId, roleId: { not: null } }, select: { roleId: true } }),
  ]);
  return new Set([
    ...(community?.gameRoleIds ?? []), ...(support ? [support.roleId] : []), ...teams.flatMap((team) => team.roleId ?? []),
    ...Object.keys(TOWER_GENRE_ROLE_IDS), TOWER_ALL_GENRES_ROLE_ID,
    ...[configuredTowerIrregularRoleId(), towerChampionRoleId()].flatMap((id) => id ?? []),
    ...roles.filter((role) => role.name === TOWER_IRREGULAR_ROLE_NAME).map((role) => role.id),
  ]);
}

export type GuildReading =
  | { status: "ok"; roles: GuildRole[]; inspection: GuildInspection | null }
  | { status: "unreadable"; reason: string };

/** Lecture du serveur (rôles, salons, rôles du bot) et contrôle des rôles déclarés. Lecture seule. */
export async function readRankRoleGuild(communityId: string, guildId: string, config: RankRolesConfig | null): Promise<GuildReading> {
  const deadline = new Date(Date.now() + 10_000);
  const [roles, channels, bot] = await Promise.all([listGuildRoles({ guildId, deadline }), listSetupChannels({ guildId, deadline }), getSetupBot({ guildId, deadline })]);
  for (const result of [roles, channels, bot]) {
    if (!result.ok) return { status: "unreadable", reason: result.kind === "rate_limited" ? "Discord demande de patienter (limite de débit)." : "Discord n’a pas répondu ou refuse la lecture." };
  }
  if (!roles.ok || !channels.ok || !bot.ok) throw new Error("lecture Discord incohérente");
  return {
    status: "ok",
    roles: roles.data.roles,
    inspection: config && inspectRankRoles({
      config, guildId, roles: roles.data.roles, channels: channels.data, botRoleIds: bot.data.roles, reserved: await reservedRoleIds(communityId, roles.data.roles),
    }),
  };
}

export type MemberPreview = { userId: string; name: string; state: "read" | "left" | "unreadable" | "refused"; add: string[]; remove: string[]; foreign: string[] };

const lotOf = (targets: RankRoleTarget[], after: string | null) => {
  const rest = targets.filter((target) => !after || target.userId > after);
  const lot = rest.slice(0, RANK_ROLE_LOT);
  return { lot, next: rest.length > lot.length ? lot[lot.length - 1].userId : null };
};

/** Aperçu d'un lot : lit les vrais rôles de chaque membre et dit ce qui changerait. N'écrit rien, dans aucun mode. */
export async function previewRankRoles(input: { communityId: string; guildId: string; config: RankRolesConfig | null; intent: RankRoleIntent; after: string | null }) {
  const { targets, unreachable } = await loadRankRoleTargets(input.communityId);
  const candidates = input.intent === "rollback" ? targets.filter((target) => [...target.traces.values()].some(isOwned)) : targets;
  const { lot, next } = lotOf(candidates, input.after);
  const deadline = new Date(Date.now() + PREVIEW_BUDGET_MS);
  const members: MemberPreview[] = [];
  let limited = false;
  for (let index = 0; index < lot.length; index += PARALLEL_READS) {
    members.push(...await Promise.all(lot.slice(index, index + PARALLEL_READS).map(async (target): Promise<MemberPreview> => {
      const base = { userId: target.userId, name: target.name, add: [], remove: [], foreign: [] };
      if (limited) return { ...base, state: "unreadable" };
      const read = await getGuildMemberRoles({ guildId: input.guildId, userId: target.discordId, deadline });
      if (!read.ok) {
        if (read.kind === "rate_limited") limited = true;
        return { ...base, state: read.kind === "not_found" ? "left" : "unreadable" };
      }
      const plan = input.intent === "rollback" || !input.config
        ? { add: [], remove: planRollback(read.data.roles, target.traces), foreign: [] }
        : planMember({ config: input.config, standing: target.standing, memberRoleIds: read.data.roles, traces: target.traces });
      return { ...base, ...plan, state: [...target.traces.values()].includes("add_failed") && plan.add.length ? "refused" : "read" };
    })));
  }
  return { members, next, total: candidates.length, unreachable, limited };
}

export const rankRoleQueueReady = (env: NodeJS.ProcessEnv = process.env): boolean =>
  rankRolesEnabled(env) && env.NOTIFICATION_EXECUTOR_ENABLED === "true" && Boolean(env.DISCORD_BOT_TOKEN?.trim());

const slotFor = (guildId: string, communityId: string, userId: string) => `${guildId}:ADMIN:${communityId}:rank-${userId}`;

/** Un passage par membre, par sens et par tranche de 10 minutes ; le plus récent remplace un passage encore en attente. */
async function enqueue(guildId: string, communityId: string, intent: RankRoleIntent, targets: RankRoleTarget[], now: Date): Promise<number> {
  let queued = 0;
  for (const target of targets) {
    const event = await createNotificationEvent({
      communityId, category: "ADMIN", eventType: RANK_ROLE_EVENT, sourceId: target.userId,
      occurrence: `${intent}:${communityId}:${Math.floor(now.getTime() / BUCKET_MS)}`, payload: { intent },
    });
    const delivery = await enqueueDelivery({
      eventId: event.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND",
      recipientKey: `rank:${target.userId}`, targetSlot: slotFor(guildId, communityId, target.userId),
    });
    if (delivery.status === "PENDING" || delivery.status === "RESERVED") queued += 1;
  }
  return queued;
}

export type QueueResult = { status: "queued"; count: number; remaining: number } | { status: "essai" | "not_ready" | "unavailable" | "config" | "blocked" | "discord" | "nothing" };

/**
 * Met en file un lot de l'administration (`after` : les 25 membres affichés) ou, sans lot, les membres que le journal montre en retard
 * (tâche planifiée, 100 au plus). Refusé en essai, et dès qu'un rôle déclaré pose problème.
 */
export async function queueRankRoleSync(input: { communityId: string; lot?: { after: string | null } }, now: Date = new Date()): Promise<QueueResult> {
  if (rankRolesMode() !== "execute") return { status: "essai" };
  if (!rankRoleQueueReady()) return { status: "not_ready" };
  const guildId = await rankRoleGuild(input.communityId);
  if (!guildId) return { status: "unavailable" };
  const parsed = readRankRolesConfig(guildId);
  if (parsed.status !== "ok") return { status: "config" };
  const { targets } = await loadRankRoleTargets(input.communityId);
  const late = input.lot ? lotOf(targets, input.lot.after).lot : targets.filter((target) => needsSync(parsed.config, target.standing, target.traces));
  if (!late.length) return { status: "nothing" };
  const reading = await readRankRoleGuild(input.communityId, guildId, parsed.config);
  if (reading.status !== "ok") return { status: "discord" };
  if (reading.inspection?.problems.length) return { status: "blocked" };
  // Départ tournant : un membre toujours refusé par Discord ne bloque pas les suivants.
  const start = late.length > CRON_LIMIT ? (Math.floor(now.getTime() / BUCKET_MS) * CRON_LIMIT) % late.length : 0;
  const batch = [...late.slice(start), ...late.slice(0, start)].slice(0, CRON_LIMIT);
  return { status: "queued", count: await enqueue(guildId, input.communityId, "sync", batch, now), remaining: late.length - batch.length };
}

/** Retour arrière : 100 membres au plus par clic, seulement ceux à qui GameNight a posé un rôle. */
export async function queueRankRoleRollback(communityId: string, now: Date = new Date()): Promise<QueueResult> {
  if (rankRolesMode() !== "rollback") return { status: "essai" };
  if (!rankRoleQueueReady()) return { status: "not_ready" };
  const guildId = await rankRoleGuild(communityId);
  if (!guildId) return { status: "unavailable" };
  const owned = (await loadRankRoleTargets(communityId)).targets.filter((target) => [...target.traces.values()].some(isOwned));
  if (!owned.length) return { status: "nothing" };
  return { status: "queued", count: await enqueue(guildId, communityId, "rollback", owned.slice(0, CRON_LIMIT), now), remaining: Math.max(0, owned.length - CRON_LIMIT) };
}

/** Tâche planifiée : toutes les communautés qui ont une correspondance déclarée. */
export async function runRankRoleCron(now: Date = new Date()): Promise<Record<string, string>> {
  const communities = await prisma.community.findMany({ where: { status: "ACTIVE", discordGuildId: { not: null } }, select: { id: true, discordGuildId: true } });
  const summary: Record<string, string> = {};
  for (const community of communities) {
    if (readRankRolesConfig(community.discordGuildId!).status === "missing") continue;
    const result = await queueRankRoleSync({ communityId: community.id }, now);
    summary[community.id] = result.status === "queued" ? `queued:${result.count}` : result.status;
  }
  return summary;
}

export const rankRoleCandidates = (roles: readonly GuildRole[]) => adoptionCandidates(roles, normalizeRoleKey);

const payloadSchema = z.object({ intent: z.enum(["sync", "rollback"]) });

export const rankRoleResolver: DeliveryResolver = {
  async resolve({ event, delivery }) {
    const payload = payloadSchema.safeParse(event.payload);
    if (event.category !== "ADMIN" || event.eventType !== RANK_ROLE_EVENT || !event.communityId || !payload.success) return { eligible: false, reason: "unresolvable" };
    const { intent } = payload.data;
    // Réglage relu au moment d'agir : repasser en essai arrête aussi ce qui attend déjà dans la file.
    if (rankRolesMode() !== (intent === "sync" ? "execute" : "rollback")) return { eligible: false, reason: "not_configured" };
    const guildId = await rankRoleGuild(event.communityId);
    if (!guildId) return { eligible: false, reason: "expired" };
    if (delivery.operation !== "SEND" || delivery.channel !== "DISCORD_CHANNEL" || delivery.transport !== "BOT"
      || delivery.recipientKey !== `rank:${event.sourceId}` || delivery.targetSlot !== slotFor(guildId, event.communityId, event.sourceId)) return { eligible: false, reason: "unresolvable" };
    return { eligible: true, action: { kind: "sync_rank_role", intent, communityId: event.communityId, userId: event.sourceId } };
  },
};
