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
const PERSONAL = "900000000000000002";
/** Compte du propriétaire de la Tour (`isTowerOwner`). */
const TOWER_OWNER_DISCORD_ID = "699223334046531636";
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
  let nextWrite: Array<() => Response | Promise<Response>>;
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
      { id: PERSONAL, name: "👑 King of the Tower", position: 45, permissions: "0", hoist: true, color: 5 },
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

  it("« King of the Tower » : jamais posé, retiré ni adopté, ni en synchro, ni au retour arrière, ni à la suppression du compte", async () => {
    const owner = await db.user.create({ data: { discordId: TOWER_OWNER_DISCORD_ID, discordName: "Propriétaire" } });
    await db.membership.create({ data: { userId: owner.id, communityId, status: "ACTIVE" } });
    guildMembers.set(TOWER_OWNER_DISCORD_ID, new Set([PERSONAL]));
    // Essai puis réel : le propriétaire reçoit le rôle « Souverain » et garde le sien.
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "");
    expect(await sync()).toEqual({ status: "essai" });
    const preview = await lib.previewRankRoles({ communityId, guildId: GUILD, config: null, intent: "rollback", after: null });
    expect(preview.members).toEqual([]);
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "execute");
    await sync();
    await drain();
    expect([...guildMembers.get(TOWER_OWNER_DISCORD_ID)!].sort()).toEqual([rangs.Souverain, grades.Bronze, PERSONAL].sort());

    // Déclaré par erreur, même « adopté » : toute la synchro est bloquée.
    for (const map of [{ rangs: { ...rangs, Souverain: PERSONAL }, grades }, { rangs: { ...rangs, Souverain: PERSONAL }, grades, adoptes: [PERSONAL] }]) {
      vi.stubEnv("DISCORD_RANK_ROLES_MAP", JSON.stringify({ [GUILD]: map }));
      expect(await sync()).toEqual({ status: "blocked" });
    }
    vi.stubEnv("DISCORD_RANK_ROLES_MAP", JSON.stringify({ [GUILD]: { rangs: { ...rangs, "King of the Tower": PERSONAL }, grades } }));
    expect(await sync()).toEqual({ status: "config" });

    // Même si le journal affirme que GameNight l'a posé, ni le retour arrière ni la suppression du compte ne le retirent.
    const claim = () => db.sensitiveOperationLog.create({ data: { action: lib.RANK_ROLE_TRACE_ACTION, communityRef: communityId, target: `${owner.id}:${PERSONAL}`, outcome: "added" } });
    await claim();
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "rollback");
    expect(await lib.queueRankRoleRollback(communityId)).toMatchObject({ status: "queued" });
    await drain();
    expect([...guildMembers.get(TOWER_OWNER_DISCORD_ID)!]).toEqual([PERSONAL]);
    await claim();
    const erasures = await lib.readRankRoleErasures(owner.id);
    await lib.enqueueRankRoleErasures({ id: owner.id, discordId: TOWER_OWNER_DISCORD_ID }, erasures);
    await drain();
    expect(erasures).toHaveLength(1);
    expect([...guildMembers.get(TOWER_OWNER_DISCORD_ID)!]).toEqual([PERSONAL]);
    expect(writes.filter((write) => write.includes(PERSONAL))).toEqual([]);
  });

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
    // Passage suivant : simple vérification, aucune écriture.
    writes = [];
    await sync(later(20));
    await drain();
    expect(writes).toEqual([]);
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
    await sync(later(20));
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
    expect(await lib.queueRankRoleRollback(communityId)).toMatchObject({ status: "queued", count: 2 });
    await drain();
    expect([...guildMembers.get(ANNA)!]).toEqual([HAND]);
    expect([...guildMembers.get(PAUL)!]).toEqual([grades.Bronze]);
    expect(await lib.queueRankRoleRollback(communityId)).toEqual({ status: "nothing" });
  });

  it("limite de débit : la livraison attend et rien n'est revendiqué ; la reprise termine", async () => {
    await db.membership.deleteMany({ where: { userId: paul } });
    nextWrite = [() => json({ message: "rate limited", retry_after: 3, global: false }, 429)];
    await sync();
    await drain();
    expect(await trace(anna)).toEqual({ [rangs["Régulier"]]: "add_waiting" });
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
  });

  it("nouveau clic juste après un refus : la pose est relancée, puis le retrait aussi, sans double écriture", async () => {
    await db.membership.deleteMany({ where: { userId: paul } });
    const refus = () => json({ code: 50013, message: "Missing Permissions" }, 403);
    const click = () => lib.queueRankRoleSync({ communityId, lot: { after: null } });
    nextWrite = [refus];
    await click();
    await drain();
    expect(writes).toEqual([]);
    expect(await Promise.all([click(), click()])).toEqual([{ status: "queued", count: 1, remaining: 0 }, { status: "queued", count: 1, remaining: 0 }]);
    await drain();
    expect(writes).toHaveLength(2);
    // Livraison déjà terminée : un clic relit le membre et remet le rôle retiré à la main.
    guildMembers.get(ANNA)!.delete(grades.Bronze);
    expect(await click()).toMatchObject({ status: "queued", count: 1 });
    await drain();
    expect(guildMembers.get(ANNA)!.has(grades.Bronze)).toBe(true);

    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "rollback");
    nextWrite = [refus];
    await lib.queueRankRoleRollback(communityId);
    await drain();
    expect(guildMembers.get(ANNA)!.size).toBe(3);
    expect(await lib.queueRankRoleRollback(communityId)).toMatchObject({ status: "queued", count: 1 });
    await drain();
    expect([...guildMembers.get(ANNA)!]).toEqual([HAND]);
    // Retour en mode réel : l'ancienne livraison de pose est bien relancée comme une pose.
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "execute");
    await click();
    await drain();
    expect(guildMembers.get(ANNA)!.has(grades.Bronze)).toBe(true);
  });

  it("vérification tournante : rôle retiré à la main et membre revenu sont réparés sans clic", async () => {
    guildMembers.get(PAUL)!.add(grades.Bronze);
    await sync();
    await drain();
    expect((await trace(paul))[grades.Bronze]).toBe("already");
    guildMembers.get(ANNA)!.delete(grades.Bronze);
    guildMembers.set(PAUL, new Set());
    await sync(later(20));
    await drain();
    expect(guildMembers.get(ANNA)!.has(grades.Bronze)).toBe(true);
    expect([...guildMembers.get(PAUL)!].sort()).toEqual([rangs["Régulier"], grades.Bronze].sort());
  });

  it("tâche planifiée : 25 membres au plus par passage", async () => {
    await db.user.createMany({ data: Array.from({ length: 60 }, (_, n) => ({ id: `m${String(n).padStart(3, "0")}`, discordId: `5000000000000000${String(n).padStart(2, "0")}`, discordName: `M${n}` })) });
    await db.membership.createMany({ data: Array.from({ length: 60 }, (_, n) => ({ userId: `m${String(n).padStart(3, "0")}`, communityId, status: "ACTIVE" as const })) });
    await lib.runRankRoleCron();
    const count = await db.notificationDelivery.count();
    expect(count).toBeGreaterThanOrEqual(15);
    expect(count).toBeLessThanOrEqual(25);
  });

  it("limite de débit pendant la lecture du serveur : « attendre », pas un refus", async () => {
    fetchMock.mockImplementationOnce(async () => json({ message: "rate limited", retry_after: 3, global: false }, 429));
    expect(await sync()).toEqual({ status: "wait" });
    expect(await db.notificationEvent.count()).toBe(0);
  });

  it("aperçu : Discord demande d'attendre un instant, tous les membres sont lus quand même", async () => {
    const parsed = (await import("./discord-rank-roles-rules")).readRankRolesConfig(GUILD);
    if (parsed.status !== "ok") throw new Error("correspondance attendue");
    fetchMock.mockImplementationOnce(async () => json({ message: "rate limited", retry_after: 0.05, global: false }, 429));
    const preview = await lib.previewRankRoles({ communityId, guildId: GUILD, config: parsed.config, intent: "sync", after: null });
    expect(preview.limited).toBe(false);
    expect(preview.members.map((member) => member.state)).toEqual(["read", "read"]);
  });

  it("aperçu : distingue l'attente demandée par Discord d'un vrai refus, et signale une pose jamais confirmée", async () => {
    const parsed = (await import("./discord-rank-roles-rules")).readRankRolesConfig(GUILD);
    if (parsed.status !== "ok") throw new Error("correspondance attendue");
    const state = async () => (await lib.previewRankRoles({ communityId, guildId: GUILD, config: parsed.config, intent: "sync", after: null })).members.find((member) => member.userId === anna);
    const log = (outcome: string) => db.sensitiveOperationLog.create({ data: { action: lib.RANK_ROLE_TRACE_ACTION, communityRef: communityId, target: `${anna}:${grades.Bronze}`, outcome } });
    await log("add_waiting");
    expect((await state())?.state).toBe("waiting");
    await log("add_failed");
    expect((await state())?.state).toBe("refused");
    await log("add_started");
    guildMembers.get(ANNA)!.add(grades.Bronze);
    expect(await state()).toMatchObject({ state: "read", unconfirmed: [grades.Bronze] });
  });

  it("communauté suspendue : la pose est refusée, le retour arrière passe", async () => {
    await sync();
    await drain();
    await db.community.update({ where: { id: communityId }, data: { status: "SUSPENDED" } });
    expect(await sync()).toEqual({ status: "unavailable" });
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "rollback");
    expect(await lib.queueRankRoleRollback(communityId)).toMatchObject({ status: "queued", count: 2 });
    await drain();
    expect([...guildMembers.get(ANNA)!]).toEqual([HAND]);
  });

  it("Tour éteinte pour ce serveur : aucun rang posé, le grade oui", async () => {
    await db.community.update({ where: { id: communityId }, data: { towerChallengesEnabled: false } });
    await sync();
    await drain();
    expect([...guildMembers.get(ANNA)!].sort()).toEqual([HAND, grades.Bronze].sort());
  });

  it("profil masqué : aucun rôle posé ; masquer son profil retire ceux déjà posés", async () => {
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    const { setProfileVisibility } = await import("./profile-visibility");
    await setProfileVisibility(paul, "HIDDEN");
    await sync();
    await drain();
    expect([...guildMembers.get(PAUL)!]).toEqual([]);
    expect(guildMembers.get(ANNA)!.size).toBe(3);
    await setProfileVisibility(anna, "HIDDEN");
    await drain();
    expect([...guildMembers.get(ANNA)!]).toEqual([HAND]);
  });

  /**
   * Journal illisible le temps de `action` : toute lecture ou écriture de ses actions échoue. La table reste déclarée avec toutes ses
   * colonnes (une vue) : une table ABSENTE est une base en retard sur le code, que la suppression de compte refuse exprès (#1144).
   */
  const withoutJournal = async <T>(action: () => Promise<T>): Promise<T> => {
    await db.$executeRawUnsafe('ALTER TABLE "SensitiveOperationLog" RENAME TO "SensitiveOperationLog_absent"');
    await db.$executeRawUnsafe('CREATE VIEW "SensitiveOperationLog" AS SELECT "id", "actorId", "action" || (1/0)::text AS "action", "communityRef", "target", "outcome", "createdAt" FROM "SensitiveOperationLog_absent"');
    try {
      return await action();
    } finally {
      await db.$executeRawUnsafe('DROP VIEW "SensitiveOperationLog"');
      await db.$executeRawUnsafe('ALTER TABLE "SensitiveOperationLog_absent" RENAME TO "SensitiveOperationLog"');
    }
  };

  it("masquer son profil avec un journal illisible : le choix est enregistré, sans erreur", async () => {
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    const { setProfileVisibility, getProfileVisibility } = await import("./profile-visibility");
    expect(await withoutJournal(() => setProfileVisibility(anna, "HIDDEN"))).toBe("saved");
    expect(await getProfileVisibility(anna)).toBe("HIDDEN");
  });

  it("profil masqué : un rôle adopté donné à la main est retiré aussi", async () => {
    vi.stubEnv("DISCORD_RANK_ROLES_MAP", JSON.stringify({ [GUILD]: { rangs, grades, adoptes: [grades.Or] } }));
    await db.userProfileVisibility.create({ data: { userId: anna, visibility: "HIDDEN" } });
    guildMembers.get(ANNA)!.add(grades.Or);
    await sync();
    await drain();
    expect([...guildMembers.get(ANNA)!]).toEqual([HAND]);
  });

  describe("compte supprimé", () => {
    const blobOps = { listPublicUrls: async () => [], deletePublic: async () => {}, deletePrivate: async () => {} };
    const erase = async () => (await import("./account-deletion")).deleteAccount(anna, { blobOps });
    const journal = () => db.sensitiveOperationLog.count({ where: { target: { startsWith: `${anna}:` } } });
    const payloads = async () => JSON.stringify((await db.notificationEvent.findMany()).map((event) => event.payload));

    it("ses rôles posés sont retirés après l'effacement, puis son identifiant Discord et ses traces partent", async () => {
      await sync();
      await drain();
      await erase();
      expect((await db.user.findUniqueOrThrow({ where: { id: anna } })).discordId).toBe(`deleted:${anna}`);
      expect(await payloads()).toContain(ANNA);
      await drain();
      expect([...guildMembers.get(ANNA)!]).toEqual([HAND]);
      expect(await payloads()).not.toContain(ANNA);
      expect(await journal()).toBe(0);
    });

    it("en essai, le retrait attend ; après 30 jours l'identifiant est effacé sans appel Discord", async () => {
      await sync();
      await drain();
      vi.stubEnv("DISCORD_RANK_ROLES_MODE", "");
      await erase();
      writes = [];
      await drain();
      expect(await payloads()).toContain(ANNA);
      await db.notificationEvent.updateMany({ data: { createdAt: new Date(Date.now() - 31 * 86_400_000) } });
      await db.notificationDelivery.updateMany({ where: { status: "PENDING" }, data: { nextAttemptAt: new Date(0) } });
      await drain();
      expect(writes).toEqual([]);
      expect(await payloads()).not.toContain(ANNA);
    });

    it("Discord refuse le retrait : l'identifiant est effacé quand même", async () => {
      await sync();
      await drain();
      await erase();
      nextWrite = [() => json({ code: 50013, message: "Missing Permissions" }, 403)];
      await drain();
      expect(await payloads()).not.toContain(ANNA);
      expect(await journal()).toBeGreaterThan(0);
    });

    it.each(["", "true"])("journal illisible (interrupteur « %s ») : la suppression va au bout", async (enabled) => {
      vi.stubEnv("DISCORD_RANK_ROLES_ENABLED", enabled);
      expect((await withoutJournal(erase)).status).toBe("deleted");
    });

    it("journal verrouillé par une autre session : la suppression va au bout sans l'attendre", async () => {
      const { PrismaClient: Client } = await import("@prisma/client");
      const other = new Client({ datasourceUrl: TEST_DATABASE_URL });
      let release = () => {};
      let locked = () => {};
      const ready = new Promise<void>((resolve) => { locked = resolve; });
      const holding = other.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('LOCK TABLE "SensitiveOperationLog" IN ACCESS EXCLUSIVE MODE');
        locked();
        await new Promise<void>((resolve) => { release = resolve; });
      }, { timeout: 60_000 });
      await ready;
      const outcome = await Promise.race([erase().then((result) => result.status), new Promise((resolve) => setTimeout(() => resolve("bloquée"), 9_000))]);
      release();
      await holding;
      await other.$disconnect();
      expect(outcome).toBe("deleted");
    }, 30_000);

    it("interrupteur éteint : rien n'est lu ni mis en file", async () => {
      await sync();
      await drain();
      vi.stubEnv("DISCORD_RANK_ROLES_ENABLED", "");
      await erase();
      expect(await payloads()).not.toContain(ANNA);
    });

    it("suppression pendant une pose : rien ne reste sur Discord ni au journal, même si Discord refuse d'abord le retrait", async () => {
      for (const refused of [false, true]) {
        const discordId = refused ? PAUL : ANNA;
        const userId = refused ? paul : anna;
        await db.membership.updateMany({ where: { userId: refused ? anna : paul }, data: { status: "REMOVED" } });
        await db.membership.updateMany({ where: { userId }, data: { status: "ACTIVE" } });
        const before = [...guildMembers.get(discordId)!];
        const { deleteAccount } = await import("./account-deletion");
        nextWrite = [
          async () => {
            await deleteAccount(userId, { blobOps });
            // Un autre passage de la file traite le retrait AVANT que Discord finisse la pose.
            await drain();
            expect(await payloads()).not.toContain(discordId);
            if (refused) nextWrite.push(() => json({}, 500));
            guildMembers.get(discordId)!.add(rangs["Régulier"]);
            return json(null, 204);
          },
        ];
        await sync();
        await drain();
        await db.notificationDelivery.updateMany({ where: { status: "PENDING" }, data: { nextAttemptAt: new Date(0) } });
        await drain();
        expect([...guildMembers.get(discordId)!]).toEqual(before);
        expect(await db.sensitiveOperationLog.count({ where: { target: { startsWith: `${userId}:` } } })).toBe(0);
        expect(await payloads()).not.toContain(discordId);
      }
    });

    it("suppression pendant une pose dont la réponse est perdue, retrait déjà traité : le rôle tenté est retiré", async () => {
      await db.membership.updateMany({ where: { userId: paul }, data: { status: "REMOVED" } });
      nextWrite = [async () => {
        await erase();
        await drain();
        guildMembers.get(ANNA)!.add(rangs["Régulier"]);
        return json({}, 500);
      }];
      await sync();
      await drain();
      expect([...guildMembers.get(ANNA)!]).toEqual([HAND]);
      expect(await journal()).toBe(0);
    });

    it("rôles déjà rendus avant la suppression : leurs lignes du journal partent, celles des autres restent", async () => {
      await sync();
      await drain();
      vi.stubEnv("DISCORD_RANK_ROLES_MODE", "rollback");
      await lib.queueRankRoleRollback(communityId);
      await drain();
      expect(await journal()).toBeGreaterThan(0);
      const others = await db.sensitiveOperationLog.count({ where: { target: { startsWith: `${paul}:` } } });
      await erase();
      expect(await journal()).toBe(0);
      expect(await db.sensitiveOperationLog.count({ where: { target: { startsWith: `${paul}:` } } })).toBe(others);
      expect(await payloads()).not.toContain(ANNA);
    });

    it("pose terminée entre la lecture du journal et l'effacement : retrait mis en file quand même", async () => {
      await db.membership.updateMany({ where: { userId: paul }, data: { status: "REMOVED" } });
      const { deleteAccount } = await import("./account-deletion");
      await deleteAccount(anna, { blobOps: { ...blobOps, deletePrivate: async () => { await sync(); await drain(); } } });
      expect(guildMembers.get(ANNA)!.size).toBe(3);
      await drain();
      expect([...guildMembers.get(ANNA)!]).toEqual([HAND]);
      expect(await journal()).toBe(0);
    });

    it("serveur perdu : la suppression passe et rien ne garde l'identifiant", async () => {
      await sync();
      await drain();
      await db.community.update({ where: { id: communityId }, data: { status: "LEFT" } });
      await erase();
      expect(await payloads()).not.toContain(ANNA);
    });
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
