import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[missions-coffre] Postgres local absent : intégrations SKIPPÉES.");

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe.skipIf(!TEST_DATABASE_URL)("missions : coffre de complétion quotidien (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./mission-service");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  const MONDAY = new Date("2026-12-21T09:00:00Z");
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
    userId = (await db.user.create({ data: { discordId: "mission-chest", discordName: "Joueur", steamId64: "76561198000000002", steamPlayXpEnabled: true } })).id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
    await giveDuplicates(communityId, userId);
  }, 30_000);

  /** Donne des doublons (une carte en 5 exemplaires = 4 recyclables) : sans eux, un seul « TCG sans doublon » a moins de 3 missions du jour. */
  async function giveDuplicates(cid = communityId, uid = userId, quantity = 5) {
    const card = await db.card.upsert({ where: { code: "test-dup" }, update: {}, create: { code: "test-dup", name: "Carte test", rarity: "COMMON" } });
    await db.cardInventory.upsert({
      where: { communityId_userId_cardId: { communityId: cid, userId: uid, cardId: card.id } },
      update: { quantity }, create: { communityId: cid, userId: uid, cardId: card.id, quantity },
    });
  }

  async function completeDaily(day = MONDAY, cid = communityId, only?: number) {
    await svc.ensureMissionsForUser(userId, cid, day, opts());
    await db.missionAssignment.updateMany({
      where: { communityId: cid, userId, scope: "DAILY", ...(only === undefined ? {} : { slot: { lt: only } }) },
      data: { progress: 1, status: "COMPLETED", completedAt: day },
    });
  }
  const boosters = async (cid = communityId) => (await db.boosterBalance.findUnique({ where: { communityId_userId: { communityId: cid, userId } } }))?.count ?? 0;
  const chestRows = (cid = communityId) => db.boosterLedger.count({ where: { communityId: cid, userId, source: "MISSION_CHEST" } });

  it("point du menu : allumé tant qu'un coffre attend, sans jamais tirer de mission", async () => {
    expect(await svc.hasMissionChestReady(userId, communityId, MONDAY)).toBe(false);
    expect(await db.missionAssignment.count()).toBe(0);
    await completeDaily();
    expect(await svc.hasMissionChestReady(userId, communityId, MONDAY)).toBe(true);
    expect(await svc.hasMissionChestReady(userId, otherCommunityId, MONDAY)).toBe(false);
    for (const name of ["TCG_ENABLED", "MISSIONS_ENABLED"]) {
      vi.stubEnv(name, "");
      expect(await svc.hasMissionChestReady(userId, communityId, MONDAY), name).toBe(false);
      vi.stubEnv(name, "true");
    }
    await svc.claimDailyChest(userId, communityId, MONDAY, USABLE);
    expect(await svc.hasMissionChestReady(userId, communityId, MONDAY)).toBe(false);
  });

  it("résumé de l'accueil : ne tire rien, puis compte les missions réellement tirées", async () => {
    const summary = () => svc.getMissionSummary(userId, communityId, MONDAY);
    expect(await summary()).toEqual({ done: 0, total: 0, next: null, chestReady: false });
    expect(await db.missionAssignment.count()).toBe(0);
    await completeDaily();
    const ready = await summary();
    expect(ready).toMatchObject({ next: null, chestReady: true });
    expect(ready!.total).toBeGreaterThan(0);
    expect(ready!.done).toBe(ready!.total);
    vi.stubEnv("MISSIONS_ENABLED", "");
    expect(await summary()).toBeNull();
  });

  it("missions du jour toutes terminées : coffre ouvrable puis ouvert, 1 booster crédité une seule fois", async () => {
    await completeDaily();
    const before = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(before.ok && before.dailyChest).toEqual({ state: "CLAIMABLE", missionsDone: true });
    expect(await svc.claimDailyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 1 });
    const second = await svc.claimDailyChest(userId, communityId, MONDAY, USABLE);
    expect(second.ok).toBe(false);
    expect(await boosters()).toBe(1);
    expect(await chestRows()).toBe(1);
    const row = await db.boosterLedger.findFirstOrThrow({ where: { source: "MISSION_CHEST" } });
    expect(row).toMatchObject({ sourceId: "daily:2026-12-21", dayKey: "2026-12-21" });
    const after = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(after.ok && after.dailyChest.state).toBe("CLAIMED");
  });

  it("6 appels concurrents : une seule récompense", async () => {
    await completeDaily();
    const results = await Promise.all(Array.from({ length: 6 }, () => svc.claimDailyChest(userId, communityId, MONDAY, USABLE)));
    expect(results.filter(r => r.ok)).toHaveLength(1);
    expect(await boosters()).toBe(1);
    expect(await chestRows()).toBe(1);
  });

  it("une mission non terminée : refus en français, rien consommé, coffre verrouillé", async () => {
    await completeDaily(MONDAY, communityId, 2);
    const res = await svc.claimDailyChest(userId, communityId, MONDAY, USABLE);
    expect(res).toEqual({ ok: false, error: "Termine toutes tes missions du jour pour ouvrir le coffre." });
    expect(await boosters()).toBe(0);
    expect(await chestRows()).toBe(0);
    const cur = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(cur.ok && cur.dailyChest).toEqual({ state: "LOCKED", missionsDone: false });
  });

  it("MISSIONS_ENABLED éteint : refus en français, rien écrit (ni booster ni mission)", async () => {
    await completeDaily();
    vi.stubEnv("MISSIONS_ENABLED", "");
    expect(await svc.claimDailyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: false, error: "Les missions ne sont pas encore ouvertes." });
    expect(await boosters()).toBe(0);
    expect(await chestRows()).toBe(0);
  });

  it("TCG_ENABLED éteint : refus même si l'appelant affirme tcgUsable, rien écrit", async () => {
    await completeDaily();
    vi.stubEnv("TCG_ENABLED", "");
    const res = await svc.claimDailyChest(userId, communityId, MONDAY, USABLE);
    expect(res).toEqual({ ok: false, error: "Le jeu de cartes n'est pas encore ouvert : le coffre ne peut pas être ouvert pour l'instant." });
    expect(await boosters()).toBe(0);
    expect(await chestRows()).toBe(0);
  });

  it("aucune mission du jour (rien généré) : refus, et l'ouverture ne génère rien", async () => {
    const res = await svc.claimDailyChest(userId, communityId, MONDAY, USABLE);
    expect(res.ok).toBe(false);
    expect(await db.missionAssignment.count()).toBe(0);
  });

  it("un seul type hors réserve : les réserves complètent à 3 (ici 3 types possibles), le coffre s'ouvre quand tout est fait", async () => {
    await db.user.update({ where: { id: userId }, data: { steamPlayXpEnabled: false } });
    await db.cardInventory.deleteMany(); // TCG sans doublon : « ouvrir un booster », puis les réserves (bibliothèque vide : pas de tierlist)
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1, true));
    expect(await db.missionAssignment.count({ where: { scope: "DAILY" } })).toBe(3);
    await db.missionAssignment.updateMany({ where: { scope: "DAILY" }, data: { progress: 1, status: "COMPLETED" } });
    expect(await svc.claimDailyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 1 });
  });

  it("TCG non utilisable : refus propre, rien consommé, mission toujours terminée, ouvrable ensuite", async () => {
    await completeDaily();
    const res = await svc.claimDailyChest(userId, communityId, MONDAY, { tcgUsable: false });
    expect(res.ok).toBe(false);
    expect(await boosters()).toBe(0);
    expect(await chestRows()).toBe(0);
    expect(await db.missionAssignment.count({ where: { scope: "DAILY", status: "COMPLETED" } })).toBe(3);
    const cur = await svc.getCurrentMissions(userId, communityId, MONDAY, opts(7, false));
    expect(cur.ok && cur.dailyChest).toEqual({ state: "LOCKED", missionsDone: true });
    expect(await svc.claimDailyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 1 });
  });

  it("aucune pénalité : coffre non ouvert un jour = perdu sans trace, le lendemain a son propre coffre", async () => {
    await completeDaily();
    const tuesday = new Date("2026-12-22T09:00:00Z");
    await db.communityMemberStats.create({ data: { communityId, userId, xpBalance: 300, xpLifetime: 800 } });
    await completeDaily(tuesday);
    expect(await svc.claimDailyChest(userId, communityId, tuesday, USABLE)).toEqual({ ok: true, boosters: 1 });
    expect(await db.boosterLedger.findMany({ where: { source: "MISSION_CHEST" } })).toHaveLength(1);
    expect(await db.missionAssignment.count({ where: { periodKey: "2026-12-21", status: "COMPLETED" } })).toBe(3);
    expect(await db.communityMemberStats.findMany()).toMatchObject([{ xpBalance: 300, xpLifetime: 800 }]);
    expect(await db.xpEvent.count()).toBe(0);
  });

  it("nouvelle journée = nouveau coffre (deux jours ouverts = 2 boosters)", async () => {
    const tuesday = new Date("2026-12-22T09:00:00Z");
    await completeDaily();
    await completeDaily(tuesday);
    expect(await svc.claimDailyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 1 });
    expect(await svc.claimDailyChest(userId, communityId, tuesday, USABLE)).toEqual({ ok: true, boosters: 2 });
  });

  it("frontière minuit Paris : 22:59Z et 23:00Z sont deux jours différents", async () => {
    const lateMonday = new Date("2026-12-21T22:59:00Z");
    const earlyTuesday = new Date("2026-12-21T23:00:00Z");
    await completeDaily(lateMonday);
    expect((await svc.claimDailyChest(userId, communityId, earlyTuesday, USABLE)).ok).toBe(false);
    expect((await svc.claimDailyChest(userId, communityId, lateMonday, USABLE)).ok).toBe(true);
  });

  it("le coffre d'un jour passé n'est plus ouvrable", async () => {
    await completeDaily();
    const wednesday = new Date("2026-12-23T09:00:00Z");
    expect((await svc.claimDailyChest(userId, communityId, wednesday, USABLE)).ok).toBe(false);
    expect(await boosters()).toBe(0);
  });

  it("des missions hebdomadaires terminées n'ouvrent rien (pas de coffre hebdomadaire)", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts());
    await db.missionAssignment.updateMany({ where: { scope: "WEEKLY" }, data: { progress: 1, status: "COMPLETED" } });
    expect((await svc.claimDailyChest(userId, communityId, MONDAY, USABLE)).ok).toBe(false);
    expect(await boosters()).toBe(0);
  });

  it("non-membre ou membre retiré : refus sans écriture", async () => {
    await completeDaily();
    const stranger = await db.user.create({ data: { discordId: "chest-x", discordName: "Inconnu" } });
    expect((await svc.claimDailyChest(stranger.id, communityId, MONDAY, USABLE)).ok).toBe(false);
    await db.membership.update({ where: { communityId_userId: { communityId, userId } }, data: { status: "REMOVED" } });
    expect((await svc.claimDailyChest(userId, communityId, MONDAY, USABLE)).ok).toBe(false);
    expect(await db.boosterLedger.count()).toBe(0);
    expect(await db.boosterBalance.count()).toBe(0);
  });

  it("isolation par communauté : le coffre d'une communauté ne crédite pas l'autre", async () => {
    await db.membership.create({ data: { communityId: otherCommunityId, userId, status: "ACTIVE" } });
    await giveDuplicates(otherCommunityId);
    await completeDaily(MONDAY, communityId);
    await completeDaily(MONDAY, otherCommunityId);
    expect(await svc.claimDailyChest(userId, communityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 1 });
    expect(await boosters(otherCommunityId)).toBe(0);
    const other = await svc.getCurrentMissions(userId, otherCommunityId, MONDAY, opts());
    expect(other.ok && other.dailyChest.state).toBe("CLAIMABLE");
    expect(await svc.claimDailyChest(userId, otherCommunityId, MONDAY, USABLE)).toEqual({ ok: true, boosters: 1 });
  });

  it("lecture sans effet de bord : getCurrentMissions n'écrit ni registre ni stock", async () => {
    await completeDaily();
    await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(await db.boosterLedger.count()).toBe(0);
    expect(await db.boosterBalance.count()).toBe(0);
  });
});
