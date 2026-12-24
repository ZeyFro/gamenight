import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { GRADE_ROLE_BLUEPRINT, RANK_ROLE_BLUEPRINT } from "./discord-rank-roles-rules";

/** PostgreSQL jetable (`TEST_DATABASE_URL`) et faux Discord : tout appel réseau passe par `fetchMock`, aucun ne sort. */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));

const GUILD = "100000000000000001";
const OTHER_GUILD = "100000000000000002";
const BOT = "300000000000000001";
const BOT_ROLE = "300000000000000002";
const HAND = "900000000000000001";
const roleId = (n: number) => `2000000000000000${String(n).padStart(2, "0")}`;
const rangs = Object.fromEntries(RANK_ROLE_BLUEPRINT.map((role, index) => [role.key, roleId(index + 1)]));
const grades = Object.fromEntries(GRADE_ROLE_BLUEPRINT.map((role, index) => [role.key, roleId(index + 21)]));
const ANNA = "400000000000000001";
const PAUL = "400000000000000002";

describe.skipIf(!TEST_DATABASE_URL)("PostgreSQL isolé — rang et grade sur Discord", () => {
  let db: PrismaClient;
  let lib: typeof import("./discord-rank-roles");
  let executor: typeof import("./notification-executor");
  let dispatch: typeof import("./notification-dispatch");
  let communityId: string;
  let anna: string;
  let paul: string;
  let guildMembers: Map<string, Set<string>>;
  let writes: string[];
  let nextWrite: Array<() => Response>;
  let botPermissions: string;

  const json = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url).replace(/^https:\/\/discord\.com\/api\/v\d+/, "");
    const method = init?.method ?? "GET";
    const write = path.match(/^\/guilds\/(\d+)\/members\/(\d+)\/roles\/(\d+)$/);
    if (write) {
      const forced = nextWrite.shift();
      if (forced) return forced();
      writes.push(`${method} ${write[2]} ${write[3]}`);
      const roles = guildMembers.get(write[2]);
      if (!roles) return json({ code: 10007, message: "Unknown Member" }, 404);
      if (method === "PUT") roles.add(write[3]); else roles.delete(write[3]);
      return json(null, 204);
    }
    if (method !== "GET") throw new Error(`écriture inattendue : ${method} ${path}`);
    if (path === "/users/@me") return json({ id: BOT });
    if (path.endsWith("/channels")) return json([]);
    if (path.endsWith("/roles")) return json([
      { id: BOT_ROLE, name: "GameNight", position: 50, permissions: botPermissions, managed: true },
      { id: HAND, name: "Vétéran du serveur", position: 1, permissions: "0" },
      ...RANK_ROLE_BLUEPRINT.map((role, index) => ({ id: rangs[role.key], name: role.name, position: 40 - index, permissions: "0", hoist: true, color: 0 })),
      ...GRADE_ROLE_BLUEPRINT.map((role, index) => ({ id: grades[role.key], name: role.name, position: 20 - index, permissions: "0", hoist: false, color: 1 })),
    ]);
    const member = path.match(/^\/guilds\/\d+\/members\/(\d+)$/)?.[1];
    if (member === BOT) return json({ roles: [BOT_ROLE] });
    const roles = member && guildMembers.get(member);
    return roles ? json({ roles: [...roles] }) : json({ code: 10007, message: "Unknown Member" }, 404);
  });

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    lib = await import("./discord-rank-roles");
    executor = await import("./notification-executor");
    dispatch = await import("./notification-dispatch");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  beforeEach(async () => {
    await db.$executeRawUnsafe(`TRUNCATE "SensitiveOperationLog", "NotificationDelivery", "NotificationEvent", "Membership", "CommunityMemberStats", "User", "Community" CASCADE`);
    communityId = (await db.community.create({ data: { slug: "tour", name: "La Tour", status: "ACTIVE", discordGuildId: GUILD, towerChallengesEnabled: true } })).id;
    const member = async (discordId: string, discordName: string) => {
      const user = await db.user.create({ data: { discordId, discordName } });
      await db.membership.create({ data: { userId: user.id, communityId, status: "ACTIVE" } });
      return user.id;
    };
    anna = await member(ANNA, "Anna");
    paul = await member(PAUL, "Paul");
    guildMembers = new Map([[ANNA, new Set([HAND])], [PAUL, new Set<string>()]]);
    writes = [];
    nextWrite = [];
    botPermissions = String(1 << 28);
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "true");
    vi.stubEnv("DISCORD_BOT_TOKEN", "faux-jeton-de-test");
    vi.stubEnv("DISCORD_RANK_ROLES_ENABLED", "true");
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "execute");
    vi.stubEnv("DISCORD_RANK_ROLES_MAP", JSON.stringify({ [GUILD]: { rangs, grades } }));
  });

  const drain = () => executor.runExecutorBatch({ resolver: dispatch.DISPATCH_RESOLVER, owner: "essai" });
  const sync = (now?: Date) => lib.queueRankRoleSync({ communityId }, now);
  const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);
  const setXp = (userId: string, xpLifetime: number) => db.communityMemberStats.upsert({ where: { communityId_userId: { communityId, userId } }, update: { xpLifetime }, create: { communityId, userId, xpLifetime } });
  const trace = async (userId: string) => Object.fromEntries((await lib.readRankRoleTraces(communityId)).get(userId) ?? []);

  it("éteint ou en essai : rien en file, rien d'écrit, même si une livraison attend déjà", async () => {
    expect(await sync()).toMatchObject({ status: "queued", count: 2 });
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "");
    expect(await sync()).toEqual({ status: "essai" });
    expect(await lib.queueRankRoleRollback(communityId)).toEqual({ status: "essai" });
    await drain();
    vi.stubEnv("DISCORD_RANK_ROLES_ENABLED", "");
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "execute");
    expect(await sync()).toEqual({ status: "essai" });
    expect(writes).toEqual([]);
    expect(await db.sensitiveOperationLog.count()).toBe(0);
  });

  it("pose les deux rôles par la file, puis n'a plus rien à faire ; le rôle donné à la main reste", async () => {
    expect(await sync()).toMatchObject({ status: "queued", count: 2, remaining: 0 });
    await drain();
    expect([...guildMembers.get(ANNA)!].sort()).toEqual([HAND, rangs["Régulier"], grades.Bronze].sort());
    expect(await trace(anna)).toEqual({ [rangs["Régulier"]]: "added", [grades.Bronze]: "added" });
    expect(await sync(later(20))).toEqual({ status: "nothing" });
  });

  it("double clic : une seule livraison par membre, une seule pose", async () => {
    await Promise.all([sync(), sync(), sync()]);
    expect(await db.notificationDelivery.count()).toBe(2);
    await Promise.all([drain(), drain()]);
    expect(writes).toHaveLength(4);
  });

  it("grade gagné : le nouveau rôle remplace l'ancien", async () => {
    await sync();
    await drain();
    await setXp(anna, 450);
    writes = [];
    expect(await sync(later(20))).toMatchObject({ status: "queued", count: 1 });
    await drain();
    expect(writes).toEqual([`PUT ${ANNA} ${grades.Argent}`, `DELETE ${ANNA} ${grades.Bronze}`]);
  });

  it("retour arrière : retire exactement ce que GameNight a posé, pas le rôle déjà porté", async () => {
    guildMembers.get(PAUL)!.add(grades.Bronze);
    await sync();
    await drain();
    expect((await trace(paul))[grades.Bronze]).toBe("already");
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "rollback");
    // Même après avoir effacé la correspondance.
    vi.stubEnv("DISCORD_RANK_ROLES_MAP", "");
    const preview = await lib.previewRankRoles({ communityId, guildId: GUILD, config: null, intent: "rollback", after: null });
    expect(preview.members.find((member) => member.userId === paul)?.remove).toEqual([rangs["Régulier"]]);
    expect(await lib.queueRankRoleRollback(communityId, later(20))).toMatchObject({ status: "queued", count: 2 });
    await drain();
    expect([...guildMembers.get(ANNA)!]).toEqual([HAND]);
    expect([...guildMembers.get(PAUL)!]).toEqual([grades.Bronze]);
    expect(await lib.queueRankRoleRollback(communityId, later(40))).toEqual({ status: "nothing" });
  });

  it("limite de débit : la livraison attend et rien n'est revendiqué ; la reprise termine", async () => {
    await db.membership.deleteMany({ where: { userId: paul } });
    nextWrite = [() => json({ message: "rate limited", retry_after: 3, global: false }, 429)];
    await sync();
    await drain();
    expect(await trace(anna)).toEqual({ [rangs["Régulier"]]: "add_failed" });
    const waiting = await db.notificationDelivery.findFirstOrThrow();
    expect(waiting.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());
    await db.notificationDelivery.updateMany({ data: { nextAttemptAt: new Date(0) } });
    await drain();
    expect(guildMembers.get(ANNA)!.has(grades.Bronze)).toBe(true);
  });

  it("refus 403 pour un membre : échec définitif pour lui, les autres passent", async () => {
    nextWrite = [() => json({ code: 50013, message: "Missing Permissions" }, 403)];
    await sync();
    await drain();
    const statuses = (await db.notificationDelivery.findMany()).map((delivery) => delivery.status).sort();
    expect(statuses).toEqual(["FAILED", "SENT"]);
    expect(await sync(later(20))).toMatchObject({ status: "queued", count: 1 });
  });

  it("réponse perdue après la pose : la reprise reconnaît le rôle comme posé par GameNight", async () => {
    await db.membership.deleteMany({ where: { userId: paul } });
    nextWrite = [() => { guildMembers.get(ANNA)!.add(rangs["Régulier"]); return json({}, 500); }];
    await sync();
    await drain();
    expect(await trace(anna)).toEqual({ [rangs["Régulier"]]: "add_started" });
    await db.notificationDelivery.updateMany({ data: { nextAttemptAt: new Date(0) } });
    await drain();
    expect(await trace(anna)).toEqual({ [rangs["Régulier"]]: "added", [grades.Bronze]: "added" });
  });

  it("membre parti de Discord : aucun échec ; ancien membre GameNight : ses rôles posés sont retirés", async () => {
    guildMembers.delete(PAUL);
    await sync();
    await drain();
    expect((await db.notificationDelivery.findMany()).every((delivery) => delivery.status === "SENT")).toBe(true);
    await db.membership.updateMany({ where: { userId: anna }, data: { status: "REMOVED" } });
    await sync(later(20));
    await drain();
    expect([...guildMembers.get(ANNA)!]).toEqual([HAND]);
  });

  it("bot sans « Gérer les rôles » : tout est bloqué avant la file", async () => {
    botPermissions = "0";
    expect(await sync()).toEqual({ status: "blocked" });
    expect(await db.notificationEvent.count()).toBe(0);
  });

  it("autre serveur : sans correspondance déclarée, aucun membre n'y est touché", async () => {
    const other = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE", discordGuildId: OTHER_GUILD } })).id;
    await db.membership.create({ data: { userId: anna, communityId: other, status: "ACTIVE" } });
    expect(await lib.queueRankRoleSync({ communityId: other })).toEqual({ status: "config" });
    await sync();
    await drain();
    expect((await lib.readRankRoleTraces(other)).size).toBe(0);
    expect(Object.keys(await lib.runRankRoleCron(later(20)))).toEqual([communityId]);
  });

  it("aperçu : dit ce qui changerait sans rien écrire", async () => {
    guildMembers.get(ANNA)!.add(grades.Or);
    const parsed = (await import("./discord-rank-roles-rules")).readRankRolesConfig(GUILD);
    if (parsed.status !== "ok") throw new Error("correspondance attendue");
    const preview = await lib.previewRankRoles({ communityId, guildId: GUILD, config: parsed.config, intent: "sync", after: null });
    expect(preview.members.find((member) => member.userId === anna)).toMatchObject({ add: [rangs["Régulier"], grades.Bronze], remove: [], foreign: [grades.Or] });
    expect(writes).toEqual([]);
    expect(await db.notificationEvent.count()).toBe(0);
  });
});
