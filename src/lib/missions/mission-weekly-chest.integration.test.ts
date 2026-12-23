import { missionWeekKey } from "./rules";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[missions-coffre-hebdo] Postgres local absent : intégrations SKIPPÉES.");

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe.skipIf(!TEST_DATABASE_URL)("missions : coffre hebdomadaire par paliers (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./mission-service");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  const MONDAY = new Date("2026-12-21T09:00:00Z"); // 2026-W52
  const USABLE = { tcgUsable: true };
  const opts = (seed = 7, tcgUsable = true) => ({ tcgUsable, rng: seeded(seed) });

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./mission-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    vi.stubEnv("MISSIONS_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("STEAM_PLAY_XP_ENABLED", "true");
    await db.$executeRawUnsafe('TRUNCATE "CardInventory", "Card", "FragmentBalance", "Friendship", "MissionAssignment", "BoosterLedger", "BoosterBalance", "CommunityMemberStats", "XpEvent", "Membership", "Community", "User" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "mission-weekly", discordName: "Joueur", steamId64: "76561198000000003", steamPlayXpEnabled: true } })).id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
  }, 30_000);

  /** Crée les missions de la semaine puis en termine `count` (les premiers emplacements). */
  async function weekWith(count: number, at = MONDAY, cid = communityId) {
    await svc.ensureMissionsForUser(userId, cid, at, opts());
    const rows = await db.missionAssignment.findMany({ where: { communityId: cid, userId, scope: "WEEKLY", periodKey: missionWeekKey(at) }, orderBy: { slot: "asc" } });
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows.slice(0, count)) {
      await db.missionAssignment.update({ where: { id: row.id }, data: { progress: row.target, status: "COMPLETED", completedAt: at } });
    }
    return rows.length;
  }
  /** Ne garde que `n` missions hebdomadaires (cas d'une semaine à moins de 3 missions). */
  async function trimWeekly(n: number, cid = communityId) {
    const rows = await db.missionAssignment.findMany({ where: { communityId: cid, userId, scope: "WEEKLY" }, orderBy: { slot: "asc" } });
    await db.missionAssignment.deleteMany({ where: { id: { in: rows.slice(n).map(r => r.id) } } });
  }
  const boosters = async (cid = communityId) => (await db.boosterBalance.findUnique({ where: { communityId_userId: { communityId: cid, userId } } }))?.count ?? 0;
  const weeklyRows = async (cid = communityId) =>
    (await db.boosterLedger.findMany({ where: { communityId: cid, userId, source: "MISSION_CHEST", sourceId: { startsWith: "weekly:" } }, orderBy: { sourceId: "asc" } })).map(r => r.sourceId);

  it("2 missions sur 3 : 1 booster (palier 1) ; puis 3 sur 3 : +1 seulement (palier 2) ; registre MISSION_CHEST", async () => {
    expect(await weekWith(2)).toBe(3);
    const before = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(before.ok && before.weeklyChest.tiers.map(t => t.state)).toEqual(["CLAIMABLE", "LOCKED"]);
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 1, credited: 1 });
    expect(await weeklyRows()).toEqual(["weekly:2026-W52:p1"]);
    const mid = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(mid.ok && mid.weeklyChest.tiers.map(t => t.state)).toEqual(["CLAIMED", "LOCKED"]);
    // Rien de plus tant que la 3e mission n'est pas faite.
    expect((await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).ok).toBe(false);
    expect(await boosters()).toBe(1);
    await weekWith(3);
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 2, credited: 1 });
    expect(await weeklyRows()).toEqual(["weekly:2026-W52:p1", "weekly:2026-W52:p2"]);
    const row = await db.boosterLedger.findFirstOrThrow({ where: { sourceId: "weekly:2026-W52:p2" } });
    expect(row).toMatchObject({ source: "MISSION_CHEST", dayKey: "2026-12-21" });
    const after = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(after.ok && after.weeklyChest.tiers.map(t => t.state)).toEqual(["CLAIMED", "CLAIMED"]);
  });

  it("3 missions d'un coup : les deux paliers sont crédités en un appel, le rejeu ne crédite rien", async () => {
    await weekWith(3);
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 2, credited: 2 });
    const replay = await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE);
    expect(replay).toEqual({ ok: false, error: "Les coffres de la semaine que tu as atteints sont déjà ouverts." });
    expect(await boosters()).toBe(2);
    expect(await weeklyRows()).toHaveLength(2);
  });

  it("6 appels concurrents : un seul crédit par palier", async () => {
    await weekWith(3);
    const results = await Promise.all(Array.from({ length: 6 }, () => svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)));
    expect(results.filter(r => r.ok)).toHaveLength(1);
    expect(await boosters()).toBe(2);
    expect(await weeklyRows()).toHaveLength(2);
  });

  it("une seule mission terminée sur 3 : refus lisible, rien consommé", async () => {
    await weekWith(1);
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: false, error: "Encore 1 mission à terminer cette semaine pour ouvrir le premier coffre." });
    expect(await boosters()).toBe(0);
    expect(await weeklyRows()).toEqual([]);
  });

  it("semaine à 2 missions : 1 sur 2 = 1 booster, 2 sur 2 = +1", async () => {
    await weekWith(0);
    await trimWeekly(2);
    const rows = await db.missionAssignment.findMany({ where: { scope: "WEEKLY" }, orderBy: { slot: "asc" } });
    await db.missionAssignment.update({ where: { id: rows[0].id }, data: { status: "COMPLETED", progress: rows[0].target } });
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 1, credited: 1 });
    await db.missionAssignment.update({ where: { id: rows[1].id }, data: { status: "COMPLETED", progress: rows[1].target } });
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 2, credited: 1 });
  });

  it("semaine à 1 mission : un seul palier, un seul booster", async () => {
    await weekWith(0);
    await trimWeekly(1);
    await db.missionAssignment.updateMany({ where: { scope: "WEEKLY" }, data: { status: "COMPLETED" } });
    const cur = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(cur.ok && cur.weeklyChest.tiers).toHaveLength(1);
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 1, credited: 1 });
    expect((await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).ok).toBe(false);
    expect(await boosters()).toBe(1);
  });

  it("aucune mission hebdomadaire : pas de coffre, rien généré", async () => {
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: false, error: "Tu n'as pas de mission cette semaine : pas de coffre hebdomadaire." });
    expect(await db.missionAssignment.count()).toBe(0);
    expect(await db.boosterLedger.count()).toBe(0);
  });

  it("TCG non utilisable : refus propre, missions toujours terminées, ouvrable ensuite", async () => {
    await weekWith(3);
    expect((await svc.claimWeeklyChest(userId, communityId, MONDAY, { tcgUsable: false })).ok).toBe(false);
    expect(await boosters()).toBe(0);
    expect(await weeklyRows()).toEqual([]);
    const cur = await svc.getCurrentMissions(userId, communityId, MONDAY, opts(7, false));
    expect(cur.ok && cur.weeklyChest.tiers.map(t => t.state)).toEqual(["LOCKED", "LOCKED"]);
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 2, credited: 2 });
  });

  it("MISSIONS_ENABLED éteint : refus en français, aucune écriture", async () => {
    await weekWith(3);
    vi.stubEnv("MISSIONS_ENABLED", "");
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: false, error: "Les missions ne sont pas encore ouvertes." });
    expect(await boosters()).toBe(0);
    expect(await db.boosterLedger.count()).toBe(0);
  });

  it("TCG_ENABLED éteint : refus même si l'appelant affirme tcgUsable, aucune écriture", async () => {
    await weekWith(3);
    vi.stubEnv("TCG_ENABLED", "");
    const res = await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE);
    expect(res).toEqual({ ok: false, error: "Le jeu de cartes n'est pas encore ouvert : le coffre ne peut pas être ouvert pour l'instant." });
    expect(await db.boosterLedger.count()).toBe(0);
    expect(await db.boosterBalance.count()).toBe(0);
  });

  it("une semaine passée n'est plus ouvrable, sans aucune conséquence ; la nouvelle semaine a son coffre", async () => {
    await weekWith(3);
    const nextMonday = new Date("2026-12-28T09:00:00Z"); // 2026-W53
    expect((await svc.claimWeeklyChest(userId, communityId, nextMonday, USABLE)).ok).toBe(false);
    expect(await boosters()).toBe(0);
    expect(await db.missionAssignment.count({ where: { periodKey: "2026-W52", status: "COMPLETED" } })).toBe(3);
    await weekWith(2, nextMonday);
    expect(await svc.claimWeeklyChest(userId, communityId, nextMonday, USABLE)).toEqual({ ok: true, boosters: 1, credited: 1 });
    expect(await weeklyRows()).toEqual(["weekly:2026-W53:p1"]);
  });

  it("semaine ISO à 53 semaines : 28/12/2026 = W53 (clé de période de 8 caractères), 04/01/2027 = 2027-W01", async () => {
    const w53 = new Date("2026-12-28T09:00:00Z");
    const w1 = new Date("2027-01-04T09:00:00Z");
    await weekWith(3, w53);
    await weekWith(3, w1);
    expect(await db.missionAssignment.count({ where: { scope: "WEEKLY", periodKey: "2026-W53" } })).toBeGreaterThan(0);
    expect(await db.missionAssignment.count({ where: { scope: "WEEKLY", periodKey: "2027-W01" } })).toBeGreaterThan(0);
    expect(await svc.claimWeeklyChest(userId, communityId, w53, USABLE)).toEqual({ ok: true, boosters: 2, credited: 2 });
    expect(await svc.claimWeeklyChest(userId, communityId, w1, USABLE)).toEqual({ ok: true, boosters: 4, credited: 2 });
    expect(await weeklyRows()).toEqual(["weekly:2026-W53:p1", "weekly:2026-W53:p2", "weekly:2027-W01:p1", "weekly:2027-W01:p2"]);
  });

  it("changement d'heure : dimanche 28/03/2027 23:59 Paris est encore dans la semaine W12, lundi 00:00 dans W13", async () => {
    const sundayNight = new Date("2027-03-28T21:59:00Z");
    const mondayMidnight = new Date("2027-03-28T22:00:00Z");
    await weekWith(3, sundayNight);
    expect((await svc.claimWeeklyChest(userId, communityId, mondayMidnight, USABLE)).ok).toBe(false);
    expect(await svc.claimWeeklyChest(userId, communityId, sundayNight, USABLE)).toEqual({ ok: true, boosters: 2, credited: 2 });
  });

  it("non-membre ou membre retiré : refus sans écriture", async () => {
    await weekWith(3);
    const stranger = await db.user.create({ data: { discordId: "weekly-x", discordName: "Inconnu" } });
    expect((await svc.claimWeeklyChest(stranger.id, communityId, MONDAY, USABLE)).ok).toBe(false);
    await db.membership.update({ where: { communityId_userId: { communityId, userId } }, data: { status: "REMOVED" } });
    expect((await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).ok).toBe(false);
    expect(await db.boosterLedger.count()).toBe(0);
    expect(await db.boosterBalance.count()).toBe(0);
  });

  it("isolation par communauté : ouvrir dans l'une ne crédite ni n'ouvre l'autre", async () => {
    await db.membership.create({ data: { communityId: otherCommunityId, userId, status: "ACTIVE" } });
    await weekWith(3, MONDAY, communityId);
    await weekWith(3, MONDAY, otherCommunityId);
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 2, credited: 2 });
    expect(await boosters(otherCommunityId)).toBe(0);
    const other = await svc.getCurrentMissions(userId, otherCommunityId, MONDAY, opts());
    expect(other.ok && other.weeklyChest.tiers.map(t => t.state)).toEqual(["CLAIMABLE", "CLAIMABLE"]);
    expect(await svc.claimWeeklyChest(userId, otherCommunityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 2, credited: 2 });
  });

  it("indépendant du coffre du jour : le registre quotidien n'ouvre pas l'hebdomadaire, et inversement", async () => {
    await weekWith(3);
    await svc.claimWeeklyChest(userId, communityId, MONDAY, USABLE);
    expect(await db.boosterLedger.count({ where: { sourceId: { startsWith: "daily:" } } })).toBe(0);
    expect((await svc.claimDailyChest(userId, communityId, MONDAY, USABLE)).ok).toBe(false);
  });

  it("lecture sans effet de bord : getCurrentMissions n'écrit ni registre ni stock", async () => {
    await weekWith(3);
    await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(await db.boosterLedger.count()).toBe(0);
    expect(await db.boosterBalance.count()).toBe(0);
  });
});
