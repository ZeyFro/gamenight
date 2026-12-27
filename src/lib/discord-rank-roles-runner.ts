import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { enqueueRankRoleErasures, readRankRoleTraces, forgetRankRoleErasure, loadRankRoleTargets, rankRoleGuild, RANK_ROLE_TRACE_ACTION, readRankRoleErasure, reservedRoleIds, type RankRoleIntent, type RankRoleTarget } from "@/lib/discord-rank-roles";
import { inspectRankRoles, isOwned, isPersonalRole, readRankRolesConfig, planMember, planRollback, rankRolesMode, type RankRolesConfig, type RoleTrace } from "@/lib/discord-rank-roles-rules";
import { addGuildMemberRole, getGuildMemberRoles, listGuildRoles, removeGuildMemberRole, type DiscordRestFailure, type DiscordRestResult, type GuildRole } from "@/lib/discord-rest";
import { recordSensitiveOperation } from "@/lib/sensitive-operation-log";

/**
 * E04 — seul endroit qui écrit un rôle de rang ou de grade, appelé PAR L'EXECUTOR (action `sync_rank_role`) pour un membre.
 * Tout est relu : réglage, correspondance, rôles du serveur, rôles du membre, rang et grade. Rejouable sans effet double
 * (PUT et DELETE idempotents). Le journal est écrit AVANT la pose (`add_started`) : après une coupure, GameNight sait que le rôle vient de lui.
 */
export interface RankRoleApi {
  listRoles(guildId: string): Promise<DiscordRestResult<{ roles: GuildRole[] }>>;
  memberRoles(guildId: string, discordId: string): Promise<DiscordRestResult<{ roles: string[] }>>;
  addRole(guildId: string, discordId: string, roleId: string): Promise<DiscordRestResult<unknown>>;
  removeRole(guildId: string, discordId: string, roleId: string): Promise<DiscordRestResult<unknown>>;
}

export const createRankRoleApi = (deadline: Date): RankRoleApi => ({
  listRoles: (guildId) => listGuildRoles({ guildId, deadline }),
  memberRoles: (guildId, userId) => getGuildMemberRoles({ guildId, userId, deadline }),
  addRole: (guildId, userId, roleId) => addGuildMemberRole({ guildId, userId, roleId, deadline }),
  removeRole: (guildId, userId, roleId) => removeGuildMemberRole({ guildId, userId, roleId, deadline }),
});

/**
 * Toute pose ou retrait passe ici (synchro, retour arrière, compte supprimé) : le rôle personnel (`isPersonalRole`) n'est jamais écrit.
 * Rôles illisibles = rien n'est écrit.
 */
function sparePersonalRoles(api: RankRoleApi): RankRoleApi {
  const write = (run: RankRoleApi["addRole"]): RankRoleApi["addRole"] => async (guildId, discordId, roleId) => {
    const listed = await api.listRoles(guildId);
    if (!listed.ok) return listed;
    return listed.data.roles.some((role) => role.id === roleId && isPersonalRole(role.name)) ? done : run(guildId, discordId, roleId);
  };
  return { ...api, addRole: write(api.addRole), removeRole: write(api.removeRole) };
}

const failure = (message: string, retryable = false): DiscordRestFailure => ({ ok: false, kind: retryable ? "server_error" : "invalid_request", message, retryable });
const done = { ok: true, data: {} } as const;

const ownedRoleIds = async (input: { communityId: string; userId: string }): Promise<string[]> =>
  [...(await readRankRoleTraces(input.communityId, input.userId)).get(input.userId) ?? []].flatMap(([roleId, last]) => (isOwned(last) ? [roleId] : []));

/** Faux dès que le compte est supprimé (identifiant Discord remplacé). */
const accountExists = async (target: RankRoleTarget): Promise<boolean> =>
  (await prisma.user.findUnique({ where: { id: target.userId }, select: { discordId: true } }))?.discordId === target.discordId;

/** Compte supprimé PENDANT ce passage : ce qui vient d'être posé est retiré et rien ne reste au journal ; refus de Discord = retrait remis en file. */
async function undoForDeletedAccount(input: { communityId: string; guildId: string; target: RankRoleTarget; attempted: readonly string[] }, api: RankRoleApi): Promise<void> {
  const { communityId, guildId, target } = input;
  // Le journal a pu être effacé par le retrait déjà traité : les rôles tentés pendant ce passage comptent aussi.
  const roleIds = [...new Set([...input.attempted, ...await ownedRoleIds({ communityId, userId: target.userId })])];
  for (const roleId of roleIds) {
    const removed = await api.removeRole(guildId, target.discordId, roleId);
    if (!removed.ok && removed.kind !== "not_found") {
      await enqueueRankRoleErasures({ id: target.userId, discordId: target.discordId }, [{ communityId, guildId, roleIds }]);
      return;
    }
  }
  await prisma.sensitiveOperationLog.deleteMany({ where: { action: RANK_ROLE_TRACE_ACTION, communityRef: communityId, target: { startsWith: `${target.userId}:` } } });
}

/** Compte supprimé : retire ses rôles d'après l'événement, puis efface l'identifiant Discord qu'il portait. */
async function runErasure(input: { intent: "erase" | "forget"; communityId: string; userId: string; eventId: string }, api: RankRoleApi): Promise<DiscordRestResult<Record<string, never>>> {
  if (input.intent === "forget") {
    logger.warn("discord:roles-rang", "Compte supprimé : serveur perdu ou délai de 30 jours dépassé, rôles à retirer à la main.", { communityId: input.communityId });
    await forgetRankRoleErasure({ ...input, withdrawn: false });
    return done;
  }
  if (rankRolesMode() === "essai") return failure("Rôles de rang et de grade en essai : rien n’est écrit.", true);
  const erasure = await readRankRoleErasure(input.eventId);
  if (!erasure) return done;
  const guildId = await rankRoleGuild(input.communityId, true);
  if (!guildId) return failure("Serveur Discord introuvable.");
  // Une pose en cours pendant la suppression a pu être notée après coup.
  for (const roleId of new Set([...erasure.roleIds, ...await ownedRoleIds(input)])) {
    const removed = await api.removeRole(guildId, erasure.discordId, roleId);
    if (!removed.ok && removed.kind !== "not_found") return removed;
  }
  await forgetRankRoleErasure({ ...input, withdrawn: true });
  return done;
}

function unexpected(error: unknown): DiscordRestFailure {
  logger.warn("discord:roles-rang", "Rôles de rang et de grade non synchronisés.", { errorType: error instanceof Error ? error.name : "unknown" });
  return failure("Rôles de rang et de grade non synchronisés.", true);
}

/** Compare le membre au plan et écrit. `config: null` = retour arrière. */
async function applyMemberRoles(input: { communityId: string; guildId: string; target: RankRoleTarget; config: RankRolesConfig | null; /** Rempli avant chaque pose. */ attempted: string[] }, api: RankRoleApi): Promise<DiscordRestResult<Record<string, never>>> {
  const { communityId, guildId, target, config } = input;
  const trace = (roleId: string, outcome: RoleTrace) =>
    recordSensitiveOperation({ actorId: null, action: RANK_ROLE_TRACE_ACTION, communityId: communityId, target: `${target.userId}:${roleId}`, outcome });

  const member = await api.memberRoles(guildId, target.discordId);
  if (!member.ok) {
    if (member.kind !== "not_found") return member;
    // Membre parti : Discord a déjà retiré ses rôles.
    for (const [roleId, last] of target.traces) if (isOwned(last)) await trace(roleId, "removed");
    return done;
  }
  const has = new Set(member.data.roles);
  const plan = config
    ? planMember({ config, standing: target.standing, hidden: target.hidden, memberRoleIds: member.data.roles, traces: target.traces })
    : { add: [], remove: planRollback(member.data.roles, target.traces) };

  for (const roleId of plan.add) {
    if (!(await accountExists(target))) return done;
    await trace(roleId, "add_started");
    input.attempted.push(roleId);
    const added = await api.addRole(guildId, target.discordId, roleId);
    if (!added.ok) {
      // Refus ou limite de débit : le rôle n'est pas à nous. Réponse perdue : `add_started` reste, le prochain passage tranche.
      if (added.kind === "rate_limited") await trace(roleId, "add_waiting");
      else if (!added.retryable) await trace(roleId, "add_failed");
      return added;
    }
    await trace(roleId, "added");
  }
  for (const roleId of plan.remove) {
    if (!(await accountExists(target))) return done;
    const removed = await api.removeRole(guildId, target.discordId, roleId);
    if (!removed.ok && removed.kind !== "not_found") return removed;
    await trace(roleId, "removed");
  }
  if (config && target.standing) {
    const wanted = [config.rangs?.get(target.standing.rang ?? ""), config.grades?.get(target.standing.grade ?? "")];
    for (const roleId of wanted) {
      if (!roleId || !has.has(roleId)) continue;
      const last = target.traces.get(roleId);
      if (last === "add_started") await trace(roleId, "added");
      else if (last !== "added" && last !== "already") await trace(roleId, "already");
    }
  }
  // Rôle posé par nous mais déjà retiré à la main sur Discord : on ne le revendique plus.
  const settled = new Set([...plan.add, ...plan.remove, ...has]);
  for (const [roleId, last] of target.traces) if (isOwned(last) && !settled.has(roleId)) await trace(roleId, "removed");
  return done;
}

export async function runRankRoleAction(
  input: { intent: RankRoleIntent | "erase" | "forget"; eventId: string; communityId: string; userId: string },
  deadline: Date,
  api: RankRoleApi = createRankRoleApi(deadline),
): Promise<DiscordRestResult<Record<string, never>>> {
  try {
    api = sparePersonalRoles(api);
    const { intent } = input;
    if (intent === "erase" || intent === "forget") return await runErasure({ ...input, intent }, api);
    if (rankRolesMode() !== (intent === "sync" ? "execute" : "rollback")) return failure("Rôles de rang et de grade en essai : rien n’est écrit.");
    const guildId = await rankRoleGuild(input.communityId, intent === "rollback");
    if (!guildId) return failure("Communauté inactive ou sans serveur Discord.");
    const target = (await loadRankRoleTargets(input.communityId)).targets.find((entry) => entry.userId === input.userId);
    // Ni membre actif, ni rôle posé par GameNight, ou compte supprimé : rien à faire.
    if (!target) return done;
    const parsed = intent === "sync" ? readRankRolesConfig(guildId) : null;
    if (parsed && parsed.status !== "ok") return failure("Correspondance des rôles absente ou invalide.");
    if (parsed?.status === "ok") {
      const listed = await api.listRoles(guildId);
      if (!listed.ok) return listed;
      const { problems } = inspectRankRoles({ config: parsed.config, guildId, roles: listed.data.roles, reserved: await reservedRoleIds(input.communityId, listed.data.roles) });
      if (problems.length) return failure(problems[0]);
    }

    const config = parsed?.status === "ok" ? parsed.config : null;
    const attempted: string[] = [];
    const result = await applyMemberRoles({ communityId: input.communityId, guildId, target, config, attempted }, api).catch((error: unknown) => unexpected(error));
    // Vérifié APRÈS les écritures : une suppression terminée pendant le passage n'a pas pu voir ce qu'il posait.
    if (await accountExists(target)) return result;
    await undoForDeletedAccount({ communityId: input.communityId, guildId, target, attempted }, api);
    return done;
  } catch (error) {
    return unexpected(error);
  }
}
