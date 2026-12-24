import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { scopedPrisma } from "@/lib/community-scoped-client";
import { normalizeRoleKey } from "@/lib/discord-guild-roles";
import {
  adoptionCandidates, dailyLot, inspectRankRoles, isOwned, needsSync, parisDayNumber, readRankRolesConfig, planMember, planRollback, rankRolesEnabled, rankRolesMode,
  type GuildInspection, type MemberStanding, type RankRolesConfig, type RoleTrace,
} from "@/lib/discord-rank-roles-rules";
import { getGuildMemberRoles, getSetupBot, listGuildRoles, listSetupChannels, type GuildRole } from "@/lib/discord-rest";
import { createNotificationEvent, enqueueDelivery } from "@/lib/notification-delivery";
import type { DeliveryResolver, TerminalDiscordFailureInput } from "@/lib/notification-executor";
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
/** Un passage de la tâche planifiée : 25 membres au plus, pour ne pas retarder les annonces de soirée dans la file (25 livraisons par passage). */
const CRON_LATE = 15;
const CRON_VERIFY = 10;
/** Compte supprimé : au-delà, l'identifiant Discord gardé pour retirer ses rôles est effacé même sans retrait. */
const ERASURE_MAX_MS = 30 * 24 * 60 * 60_000;
const PREVIEW_BUDGET_MS = 20_000;
const PARALLEL_READS = 5;
const SNOWFLAKE = /^\d{16,20}$/;

export type RankRoleIntent = "sync" | "rollback";
export type RankRoleTarget = { userId: string; discordId: string; name: string; /** Profil masqué : aucun rôle, comme un ancien membre. */ hidden: boolean; standing: MemberStanding | null; traces: ReadonlyMap<string, RoleTrace> };

export async function readRankRoleTraces(communityId: string, userId?: string): Promise<Map<string, Map<string, RoleTrace>>> {
  const rows = await prisma.$queryRaw<{ target: string; outcome: RoleTrace }[]>`
    SELECT DISTINCT ON (target) target, outcome FROM "SensitiveOperationLog"
    WHERE action = ${RANK_ROLE_TRACE_ACTION} AND "communityRef" = ${communityId} AND target IS NOT NULL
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
  const [board, traces, community] = await Promise.all([
    getScoreboard("global", { communityId }), readRankRoleTraces(communityId),
    prisma.community.findUnique({ where: { id: communityId }, select: { towerChallengesEnabled: true } }),
  ]);
  // Tour éteinte pour ce serveur : rang inconnu, jamais « Régulier » par défaut.
  const standings = new Map(board.map((entry) => [entry.userId, { rang: community?.towerChallengesEnabled ? entry.towerRank : null, grade: entry.rank.name }]));
  const former = [...traces].filter(([userId, roles]) => !standings.has(userId) && [...roles.values()].some(isOwned)).map(([userId]) => userId);
  const users = await prisma.user.findMany({
    where: { id: { in: [...standings.keys(), ...former] } }, orderBy: { id: "asc" }, select: { id: true, discordId: true, discordName: true, profileVisibility: { select: { visibility: true } } },
  });
  const targets = users.filter((user) => SNOWFLAKE.test(user.discordId)).map((user) => {
    const hidden = user.profileVisibility?.visibility === "HIDDEN";
    return {
      userId: user.id, discordId: user.discordId, name: user.discordName, hidden,
      standing: hidden ? null : standings.get(user.id) ?? null, traces: traces.get(user.id) ?? new Map<string, RoleTrace>(),
    };
  });
  const reachable = new Set(targets.map((target) => target.userId));
  return { targets, unreachable: former.filter((userId) => !reachable.has(userId)).length };
}

/** États où un retrait reste possible : le bot est encore sur le serveur. */
export const WITHDRAW_STATUSES = ["ACTIVE", "SUSPENDED", "ARCHIVED"] as const;

/** Serveur Discord d'une communauté ACTIVE (ou suspendue / archivée pour un retrait), sinon `null`. */
export async function rankRoleGuild(communityId: string, withdrawOnly = false): Promise<string | null> {
  const community = await prisma.community.findFirst({ where: { id: communityId, status: withdrawOnly ? { in: [...WITHDRAW_STATUSES] } : "ACTIVE" }, select: { discordGuildId: true } });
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
  | { status: "unreadable"; limited: boolean; reason: string };

/** Lecture du serveur (rôles, salons, rôles du bot) et contrôle des rôles déclarés. Lecture seule. */
export async function readRankRoleGuild(communityId: string, guildId: string, config: RankRolesConfig | null): Promise<GuildReading> {
  const deadline = new Date(Date.now() + 10_000);
  const [roles, channels, bot] = await Promise.all([listGuildRoles({ guildId, deadline }), listSetupChannels({ guildId, deadline }), getSetupBot({ guildId, deadline })]);
  for (const result of [roles, channels, bot]) {
    if (!result.ok) return { status: "unreadable", limited: result.kind === "rate_limited", reason: result.kind === "rate_limited" ? "Discord demande de patienter (limite de débit)." : "Discord n’a pas répondu ou refuse la lecture." };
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

export type MemberPreview = { userId: string; name: string; state: "read" | "left" | "unreadable" | "refused" | "waiting"; hidden: boolean; add: string[]; remove: string[]; foreign: string[]; /** Portés, mais Discord n'a jamais confirmé la pose. */ unconfirmed: string[] };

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
      const base = { userId: target.userId, name: target.name, hidden: target.hidden, add: [], remove: [], foreign: [], unconfirmed: [] };
      if (limited) return { ...base, state: "unreadable" };
      const read = await getGuildMemberRoles({ guildId: input.guildId, userId: target.discordId, deadline });
      if (!read.ok) {
        if (read.kind === "rate_limited") limited = true;
        return { ...base, state: read.kind === "not_found" ? "left" : "unreadable" };
      }
      const plan = input.intent === "rollback" || !input.config
        ? { add: [], remove: planRollback(read.data.roles, target.traces), foreign: [] }
        : planMember({ config: input.config, standing: target.standing, memberRoleIds: read.data.roles, traces: target.traces });
      const last = plan.add.map((id) => target.traces.get(id));
      return {
        ...base, ...plan, unconfirmed: read.data.roles.filter((id) => target.traces.get(id) === "add_started"),
        state: last.includes("add_failed") ? "refused" : last.includes("add_waiting") ? "waiting" : "read",
      };
    })));
  }
  return { members, next, total: candidates.length, unreachable, limited };
}

export const rankRoleQueueReady = (env: NodeJS.ProcessEnv = process.env): boolean =>
  rankRolesEnabled(env) && env.NOTIFICATION_EXECUTOR_ENABLED === "true" && Boolean(env.DISCORD_BOT_TOKEN?.trim());

const slotFor = (guildId: string, communityId: string, intent: RankRoleIntent | "erase", userId: string) => `${guildId}:ADMIN:${communityId}:rank-${intent}-${userId}`;

/**
 * UNE livraison par membre et par sens, ré-armée si elle est terminée ou en échec : un nouveau clic relance vraiment, un double clic retrouve
 * celle qui attend. Seul le sens permis par le réglage est exécuté (résolveur et runner). Renvoie ce qui attend réellement.
 */
async function enqueue(guildId: string, communityId: string, intent: RankRoleIntent, targets: ReadonlyArray<{ userId: string }>): Promise<number> {
  let queued = 0;
  for (const target of targets) {
    const event = await createNotificationEvent({
      communityId, category: "ADMIN", eventType: RANK_ROLE_EVENT, sourceId: target.userId,
      occurrence: `${intent}:${communityId}`, payload: { intent },
    });
    const delivery = await enqueueDelivery({
      eventId: event.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND", rearm: true,
      recipientKey: `rank:${target.userId}`, targetSlot: slotFor(guildId, communityId, intent, target.userId),
    });
    if (delivery.status === "PENDING" || delivery.status === "RESERVED") queued += 1;
  }
  return queued;
}

export type QueueResult = { status: "queued"; count: number; remaining: number } | { status: "essai" | "not_ready" | "unavailable" | "config" | "blocked" | "discord" | "wait" | "nothing" };

const queuedResult = (count: number, remaining: number): QueueResult => (count > 0 ? { status: "queued", count, remaining } : { status: "nothing" });

/**
 * Met en file un lot de l'administration (`after` : les 25 membres affichés) ou, sans lot (tâche planifiée), 15 membres
 * que le journal montre en retard et 10 autres à revérifier sur Discord (rôle retiré à la main, membre revenu), à tour de rôle. Refusé en essai, et dès qu'un rôle déclaré pose problème.
 */
export async function queueRankRoleSync(input: { communityId: string; lot?: { after: string | null } }, now: Date = new Date()): Promise<QueueResult> {
  if (rankRolesMode() !== "execute") return { status: "essai" };
  if (!rankRoleQueueReady()) return { status: "not_ready" };
  const guildId = await rankRoleGuild(input.communityId);
  if (!guildId) return { status: "unavailable" };
  const parsed = readRankRolesConfig(guildId);
  if (parsed.status !== "ok") return { status: "config" };
  const { targets } = await loadRankRoleTargets(input.communityId);
  const isLate = (target: RankRoleTarget) => needsSync(parsed.config, target.standing, target.traces);
  const late = input.lot ? lotOf(targets, input.lot.after).lot : targets.filter(isLate);
  const day = parisDayNumber(now);
  const batch = input.lot ? late : [...new Set([...dailyLot(targets, day, CRON_LATE, isLate), ...dailyLot(targets, day, CRON_VERIFY)])];
  if (!batch.length) return { status: "nothing" };
  const reading = await readRankRoleGuild(input.communityId, guildId, parsed.config);
  if (reading.status !== "ok") return { status: reading.limited ? "wait" : "discord" };
  if (reading.inspection?.problems.length) return { status: "blocked" };
  return queuedResult(await enqueue(guildId, input.communityId, "sync", batch), late.filter((target) => !batch.includes(target)).length);
}

/** Retour arrière du lot affiché (25 membres) : seulement ceux à qui GameNight a posé un rôle, même communauté suspendue ou archivée. */
export async function queueRankRoleRollback(communityId: string, after: string | null = null): Promise<QueueResult> {
  if (rankRolesMode() !== "rollback") return { status: "essai" };
  if (!rankRoleQueueReady()) return { status: "not_ready" };
  const guildId = await rankRoleGuild(communityId, true);
  if (!guildId) return { status: "unavailable" };
  const owned = (await loadRankRoleTargets(communityId)).targets.filter((target) => [...target.traces.values()].some(isOwned));
  if (!owned.length) return { status: "nothing" };
  const { lot } = lotOf(owned, after);
  return queuedResult(await enqueue(guildId, communityId, "rollback", lot), owned.length - lot.length);
}

/** Profil masqué : retrait mis en file tout de suite, sans attendre la tâche planifiée (qui rattrape sinon). Rien hors du mode réel. */
export async function queueRankRoleWithdrawals(userId: string): Promise<void> {
  if (rankRolesMode() !== "execute" || !rankRoleQueueReady()) return;
  const communities = await prisma.sensitiveOperationLog.findMany({
    where: { action: RANK_ROLE_TRACE_ACTION, target: { startsWith: `${userId}:` }, communityRef: { not: null } }, distinct: ["communityRef"], select: { communityRef: true },
  });
  for (const { communityRef } of communities) {
    const guildId = communityRef && await rankRoleGuild(communityRef);
    if (guildId) await enqueue(guildId, communityRef, "sync", [{ userId }]);
  }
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

const payloadSchema = z.object({ intent: z.enum(["sync", "rollback", "erase"]) });
const erasureSchema = z.object({ intent: z.literal("erase"), discordId: z.string().regex(SNOWFLAKE), roleIds: z.array(z.string().regex(SNOWFLAKE)) });

/**
 * Suppression de compte, DANS sa transaction et avant l'effacement de la ligne `User` : met en file le retrait des rôles posés par GameNight.
 * L'événement garde l'identifiant Discord le temps du retrait seulement (`forgetRankRoleErasure`). Sans serveur joignable, la suppression continue.
 */
export async function enqueueRankRoleErasures(tx: Prisma.TransactionClient, user: { id: string; discordId: string }): Promise<number> {
  const rows = await tx.$queryRaw<{ communityId: string; roleId: string; outcome: RoleTrace }[]>`
    SELECT DISTINCT ON ("communityRef", target) "communityRef" AS "communityId", split_part(target, ':', 2) AS "roleId", outcome
    FROM "SensitiveOperationLog" WHERE action = ${RANK_ROLE_TRACE_ACTION} AND split_part(target, ':', 1) = ${user.id} AND "communityRef" IS NOT NULL
    ORDER BY "communityRef", target, "createdAt" DESC, id DESC
  `;
  const owned = rows.filter((row) => isOwned(row.outcome));
  // Traces sans rôle à retirer : plus aucune utilité une fois le compte supprimé.
  await tx.sensitiveOperationLog.deleteMany({ where: { action: RANK_ROLE_TRACE_ACTION, target: { startsWith: `${user.id}:`, notIn: owned.map((row) => `${user.id}:${row.roleId}`) } } });
  let queued = 0;
  for (const communityId of new Set(owned.map((row) => row.communityId))) {
    const community = await tx.community.findFirst({ where: { id: communityId, status: { in: [...WITHDRAW_STATUSES] } }, select: { discordGuildId: true } });
    const guildId = community?.discordGuildId;
    if (!guildId || !SNOWFLAKE.test(guildId) || !SNOWFLAKE.test(user.discordId)) {
      logger.warn("discord:roles-rang", "Compte supprimé : serveur injoignable, rôles à retirer à la main.", { communityId });
      continue;
    }
    const event = await createNotificationEvent({
      communityId, category: "ADMIN", eventType: RANK_ROLE_EVENT, sourceId: user.id, occurrence: `erase:${communityId}`,
      payload: { intent: "erase", discordId: user.discordId, roleIds: owned.filter((row) => row.communityId === communityId).map((row) => row.roleId) },
    }, tx);
    await enqueueDelivery({
      eventId: event.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND",
      recipientKey: `rank:${user.id}`, targetSlot: slotFor(guildId, communityId, "erase", user.id),
    }, tx);
    queued += 1;
  }
  return queued;
}

export async function readRankRoleErasure(eventId: string) {
  const event = await prisma.notificationEvent.findUnique({ where: { id: eventId }, select: { payload: true } });
  const parsed = erasureSchema.safeParse(event?.payload);
  return parsed.success ? parsed.data : null;
}

/** Efface l'identifiant Discord gardé pour le retrait, et les traces de la personne si ses rôles sont bien partis. */
export async function forgetRankRoleErasure(input: { eventId: string; communityId: string; userId: string; withdrawn: boolean }, db: Pick<Prisma.TransactionClient, "notificationEvent" | "sensitiveOperationLog"> = prisma): Promise<void> {
  await db.notificationEvent.update({ where: { id: input.eventId }, data: { payload: { intent: "erase" } } });
  if (input.withdrawn) await db.sensitiveOperationLog.deleteMany({ where: { action: RANK_ROLE_TRACE_ACTION, communityRef: input.communityId, target: { startsWith: `${input.userId}:` } } });
}

/** Retrait définitivement refusé par Discord : l'identifiant est effacé quand même, et l'échec est visible dans /admin/erreurs. */
export async function handleRankRoleTerminalFailure({ event, db }: TerminalDiscordFailureInput): Promise<void> {
  if (!event.communityId || payloadSchema.safeParse(event.payload).data?.intent !== "erase") return;
  await forgetRankRoleErasure({ eventId: event.id, communityId: event.communityId, userId: event.sourceId, withdrawn: false }, db as Prisma.TransactionClient);
  persistServerError("discord:roles-rang", new Error("Compte supprimé : Discord a refusé le retrait de ses rôles de rang ou de grade, à retirer à la main."));
}

export const rankRoleResolver: DeliveryResolver = {
  async resolve({ event, delivery, now }) {
    const payload = payloadSchema.safeParse(event.payload);
    if (event.category !== "ADMIN" || event.eventType !== RANK_ROLE_EVENT || !event.communityId || !payload.success) return { eligible: false, reason: "unresolvable" };
    const { intent } = payload.data;
    // Réglage relu au moment d'agir : repasser en essai arrête aussi ce qui attend déjà dans la file.
    const action = { kind: "sync_rank_role", communityId: event.communityId, userId: event.sourceId, eventId: event.id } as const;
    const guildId = await rankRoleGuild(event.communityId, intent !== "sync");
    if (intent === "erase") {
      // Compte supprimé : serveur perdu ou délai dépassé, on n'attend plus et l'identifiant Discord est effacé.
      if (!guildId || now.getTime() - event.createdAt.getTime() > ERASURE_MAX_MS) return { eligible: true, action: { ...action, intent: "forget" } };
      // En essai, le retrait attend sans consommer de tentative.
      if (rankRolesMode() === "essai") return { eligible: false, reason: "configuration_unavailable" };
    } else if (rankRolesMode() !== (intent === "sync" ? "execute" : "rollback")) return { eligible: false, reason: "not_configured" };
    if (!guildId) return { eligible: false, reason: "expired" };
    if (delivery.operation !== "SEND" || delivery.channel !== "DISCORD_CHANNEL" || delivery.transport !== "BOT"
      || delivery.recipientKey !== `rank:${event.sourceId}` || delivery.targetSlot !== slotFor(guildId, event.communityId, intent, event.sourceId)) return { eligible: false, reason: "unresolvable" };
    return { eligible: true, action: { ...action, intent } };
  },
};
