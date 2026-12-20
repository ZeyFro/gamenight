import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[missions-service] Postgres local absent : intégrations SKIPPÉES.");

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe.skipIf(!TEST_DATABASE_URL)("missions : génération paresseuse (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./mission-service");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  const MONDAY = new Date("2026-12-21T09:00:00Z");
  const opts = (seed = 7, tcgUsable = true) => ({ tcgUsable, rng: seeded(seed) });

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./mission-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "MissionAssignment", "CommunityMemberStats", "XpEvent", "Membership", "Community", "User" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "mission-svc", discordName: "Joueur", steamId64: "76561198000000001", steamPlayXpEnabled: true } })).id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
  }, 30_000);

  it("crée 3 missions du jour et 3 de la semaine, séparées par portée", async () => {
    const res = await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts());
    expect(res).toEqual({ ok: true, created: 6 });
    const current = await svc.getCurrentMissions(userId, communityId, MONDAY, opts(99));
    expect(current.ok).toBe(true);
    if (!current.ok) return;
    expect(current.dailyPeriodKey).toBe("2026-12-21");
    expect(current.weeklyPeriodKey).toBe("2026-W52");
    expect(current.daily).toHaveLength(3);
    expect(current.weekly).toHaveLength(3);
    expect(current.daily.map(m => m.slot)).toEqual([0, 1, 2]);
    for (const m of [...current.daily, ...current.weekly]) expect(m).toMatchObject({ progress: 0, percent: 0, status: "ACTIVE" });
    expect(await db.missionAssignment.count({ where: { scope: "DAILY" } })).toBe(3);
    expect(await db.missionAssignment.count({ where: { scope: "WEEKLY" } })).toBe(3);
  });

  it("idempotent : un rejeu (même avec un autre tirage) ne change rien", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    const before = await db.missionAssignment.findMany({ orderBy: [{ scope: "asc" }, { slot: "asc" }] });
    expect(await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(2))).toEqual({ ok: true, created: 0 });
    const after = await db.missionAssignment.findMany({ orderBy: [{ scope: "asc" }, { slot: "asc" }] });
    expect(after).toEqual(before);
  });

  it("appels concurrents : une seule génération, aucun doublon de type", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(i + 1))));
    expect(results.every(r => r.ok)).toBe(true);
    expect(results.reduce((n, r) => n + (r.ok ? r.created : 0), 0)).toBe(6);
    for (const scope of ["DAILY", "WEEKLY"] as const) {
      const rows = await db.missionAssignment.findMany({ where: { scope } });
      expect(rows).toHaveLength(3);
      expect(new Set(rows.map(r => r.missionType)).size).toBe(3);
    }
  });

  it("jour et semaine séparés : le lendemain crée un nouveau jour, la même semaine reste intacte", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    const weekly = await db.missionAssignment.findMany({ where: { scope: "WEEKLY" } });
    const tuesday = new Date("2026-12-22T09:00:00Z");
    expect(await svc.ensureMissionsForUser(userId, communityId, tuesday, opts(2))).toEqual({ ok: true, created: 3 });
    expect(await db.missionAssignment.findMany({ where: { scope: "WEEKLY" } })).toEqual(weekly);
    expect(await db.missionAssignment.count({ where: { scope: "DAILY" } })).toBe(6);
  });

  it("aucune punition : nouvelle période = nouvelles missions, anciennes intactes (même non terminées)", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    const first = await db.missionAssignment.findMany({ where: { scope: "DAILY" }, orderBy: { slot: "asc" } });
    await db.missionAssignment.update({ where: { id: first[0].id }, data: { progress: 1, status: "COMPLETED", completedAt: MONDAY } });
    await db.communityMemberStats.create({ data: { communityId, userId, xpBalance: 500, xpLifetime: 900 } });
    const snapshot = async () => ({ stats: await db.communityMemberStats.findMany(), events: await db.xpEvent.count() });
    const xpBefore = await snapshot();
    const nextWeek = new Date("2026-12-28T09:00:00Z");
    expect(await svc.ensureMissionsForUser(userId, communityId, nextWeek, opts(3))).toEqual({ ok: true, created: 6 });
    const old = await db.missionAssignment.findMany({ where: { periodKey: "2026-12-21" }, orderBy: { slot: "asc" } });
    expect(old.map(r => ({ status: r.status, progress: r.progress }))).toEqual([
      { status: "COMPLETED", progress: 1 }, { status: "ACTIVE", progress: 0 }, { status: "ACTIVE", progress: 0 },
    ]);
    expect(await db.missionAssignment.count()).toBe(12);
    expect(await snapshot()).toEqual(xpBefore);
    const current = await svc.getCurrentMissions(userId, communityId, nextWeek, opts(4));
    expect(current.ok && current.daily.every(m => m.status === "ACTIVE")).toBe(true);
  });

  it("une mission terminée n'est pas régénérée dans la même période (pas de reroll)", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    await db.missionAssignment.updateMany({ where: { scope: "DAILY" }, data: { progress: 1, status: "COMPLETED" } });
    expect(await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(5))).toEqual({ ok: true, created: 0 });
    expect(await db.missionAssignment.count({ where: { scope: "DAILY", status: "COMPLETED" } })).toBe(3);
  });

  it("peu de types éligibles : sans Steam partagé ni TCG, 1 mission du jour (« soirée validée »), pas de remplissage", async () => {
    await db.user.update({ where: { id: userId }, data: { steamPlayXpEnabled: false } });
    expect(await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1, false))).toEqual({ ok: true, created: 2 });
    const rows = await db.missionAssignment.findMany();
    expect(rows.map(r => `${r.scope}:${r.missionType}`).sort()).toEqual(["DAILY:SESSION_VALIDATED", "WEEKLY:SESSION_VALIDATED"]);
  });

  it("confidentialité : Steam lié mais réglage éteint = aucune mission Steam", async () => {
    await db.user.update({ where: { id: userId }, data: { steamPlayXpEnabled: false } });
    for (let seed = 1; seed <= 20; seed++) {
      await db.missionAssignment.deleteMany();
      await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(seed, true));
      const types = (await db.missionAssignment.findMany()).map(r => r.missionType);
      expect(types.some(t => t.startsWith("STEAM_"))).toBe(false);
    }
  });

  it("non-membre : refus propre sans écriture", async () => {
    const stranger = await db.user.create({ data: { discordId: "mission-x", discordName: "Inconnu" } });
    const res = await svc.ensureMissionsForUser(stranger.id, communityId, MONDAY, opts());
    expect(res.ok).toBe(false);
    expect(await svc.getCurrentMissions(stranger.id, communityId, MONDAY, opts())).toMatchObject({ ok: false });
    await db.membership.update({ where: { communityId_userId: { communityId, userId } }, data: { status: "REMOVED" } });
    expect((await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts())).ok).toBe(false);
    expect(await db.missionAssignment.count()).toBe(0);
  });

  it("utilisateur inconnu : refus propre", async () => {
    expect((await svc.ensureMissionsForUser("inexistant", communityId, MONDAY, opts())).ok).toBe(false);
  });

  it("isolation par communauté : missions distinctes, lecture limitée à la communauté demandée", async () => {
    await db.membership.create({ data: { communityId: otherCommunityId, userId, status: "ACTIVE" } });
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    expect(await db.missionAssignment.count({ where: { communityId: otherCommunityId } })).toBe(0);
    await svc.ensureMissionsForUser(userId, otherCommunityId, MONDAY, opts(2));
    expect(await db.missionAssignment.count({ where: { communityId } })).toBe(6);
    expect(await db.missionAssignment.count({ where: { communityId: otherCommunityId } })).toBe(6);
    const current = await svc.getCurrentMissions(userId, otherCommunityId, MONDAY, opts());
    expect(current.ok && current.daily.length + current.weekly.length).toBe(6);
  });

  it("libellés français via plural", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    const current = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    if (!current.ok) throw new Error("attendu ok");
    for (const m of [...current.daily, ...current.weekly]) expect(m.label).toMatch(new RegExp(`${m.target} `));
  });
});
