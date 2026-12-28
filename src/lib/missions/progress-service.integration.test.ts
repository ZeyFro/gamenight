import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[missions-progression] Postgres local absent : intégrations SKIPPÉES.");

type Scope = "DAILY" | "WEEKLY";

describe.skipIf(!TEST_DATABASE_URL)("missions : progression (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let progress: typeof import("./progress-service");
  let svc: typeof import("./mission-service");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  const MONDAY = new Date("2026-12-21T09:00:00Z"); // jour 2026-12-21, semaine 2026-W52
  const DAY = "2026-12-21";
  const WEEK = "2026-W52";

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    progress = await import("./progress-service");
    svc = await import("./mission-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    vi.stubEnv("MISSIONS_ENABLED", "true");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    await db.$executeRawUnsafe('TRUNCATE "CardInventory", "Card", "MissionAssignment", "BoosterLedger", "BoosterBalance", "CommunityMemberStats", "XpEvent", "Membership", "Community", "User" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    userId = (await db.user.create({ data: { discordId: "mission-progress", discordName: "Joueur" } })).id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const seed = (scope: Scope, missionType: string, target: number, opts: { periodKey?: string; slot?: number; cid?: string; uid?: string } = {}) =>
    db.missionAssignment.create({
      data: { communityId: opts.cid ?? communityId, userId: opts.uid ?? userId, scope, periodKey: opts.periodKey ?? (scope === "DAILY" ? DAY : WEEK), slot: opts.slot ?? 0, missionType, target },
    });
  // La génération à la volée remplit aussi la portée absente : les tests qui ne sèment qu'une portée lisent cette portée seulement.
const rows = (scope?: Scope) => db.missionAssignment.findMany({ where: scope ? { scope } : {}, orderBy: [{ scope: "asc" }, { slot: "asc" }] });
  const record = (type: string, amount = 1, uid = userId, cid: string | null = communityId) => progress.recordMissionProgress(uid, cid, type, amount, MONDAY);

  it("interrupteur éteint : rien n'est écrit, même pas de génération", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "");
    await seed("DAILY", "CARD_RECYCLED", 2);
    expect(await record("CARD_RECYCLED", 5)).toEqual({ updated: 0, completed: 0 });
    expect(await record("SESSION_VALIDATED", 1)).toEqual({ updated: 0, completed: 0 });
    expect((await rows()).map(r => r.progress)).toEqual([0]);
    expect(await db.missionAssignment.count()).toBe(1);
  });

  it("jour ET semaine séparés, bornés à la cible, complétion idempotente", async () => {
    await seed("DAILY", "CARD_RECYCLED", 2);
    await seed("WEEKLY", "CARD_RECYCLED", 6);
    expect(await record("CARD_RECYCLED", 5)).toEqual({ updated: 2, completed: 1 });
    let [daily, weekly] = await rows();
    expect(daily).toMatchObject({ scope: "DAILY", progress: 2, status: "COMPLETED", completedAt: MONDAY });
    expect(weekly).toMatchObject({ scope: "WEEKLY", progress: 5, status: "ACTIVE", completedAt: null });
    // La mission du jour est terminée : plus rien ne bouge ; la semaine se termine à sa cible, jamais au-delà.
    expect(await record("CARD_RECYCLED", 5)).toEqual({ updated: 1, completed: 1 });
    [daily, weekly] = await rows();
    expect(daily).toMatchObject({ progress: 2, status: "COMPLETED", completedAt: MONDAY });
    expect(weekly).toMatchObject({ progress: 6, status: "COMPLETED" });
    const frozen = weekly.completedAt;
    expect(await progress.recordMissionProgress(userId, communityId, "CARD_RECYCLED", 3, new Date("2026-12-22T09:00:00Z"))).toEqual({ updated: 0, completed: 0 });
    expect((await rows("WEEKLY"))[0].completedAt).toEqual(frozen);
  });

  it("seul le type signalé avance ; type inconnu et quantité invalide sans effet", async () => {
    await seed("DAILY", "CARD_RECYCLED", 2, { slot: 0 });
    await seed("DAILY", "BOOSTER_OPENED", 1, { slot: 1 });
    await record("BOOSTER_OPENED", 1);
    expect((await rows("DAILY")).map(r => [r.missionType, r.progress])).toEqual([["CARD_RECYCLED", 0], ["BOOSTER_OPENED", 1]]);
    for (const [type, amount] of [["INCONNU", 1], ["CARD_RECYCLED", 0], ["CARD_RECYCLED", -2], ["CARD_RECYCLED", Number.NaN]] as const) {
      expect(await record(type, amount)).toEqual({ updated: 0, completed: 0 });
    }
    expect((await rows("DAILY"))[0].progress).toBe(0);
  });

  it("une période passée n'est jamais modifiée", async () => {
    await seed("DAILY", "CARD_RECYCLED", 2, { periodKey: "2026-12-20" });
    await seed("WEEKLY", "CARD_RECYCLED", 6, { periodKey: "2026-W51" });
    await seed("DAILY", "CARD_RECYCLED", 2, { slot: 1 });
    await record("CARD_RECYCLED", 1);
    const all = await rows();
    expect(all.filter(r => r.periodKey === "2026-12-20" || r.periodKey === "2026-W51").map(r => r.progress)).toEqual([0, 0]);
    expect(all.find(r => r.periodKey === DAY)?.progress).toBe(1);
  });

  it("première action du jour : les missions sont générées à la volée puis comptées", async () => {
    // Ni Steam ni TCG ni jeu à voter : les réserves au jour ; « soirée validée » et « proposer un jeu » en semaine.
    const out = await record("SESSION_VALIDATED", 1);
    const all = await rows();
    expect(all.map(r => [r.scope, r.missionType, r.progress]).sort()).toEqual([
      ["DAILY", "AVAILABILITY_SET", 0], ["DAILY", "WISHLIST_PROPOSED", 0], ["WEEKLY", "SESSION_VALIDATED", 1], ["WEEKLY", "WISHLIST_PROPOSED", 0],
    ]);
    expect(out.updated).toBe(1);
  });

  it("type Steam : sans partage Steam, aucune progression et aucune génération", async () => {
    await db.user.update({ where: { id: userId }, data: { steamId64: "76561198000000010", steamPlayXpEnabled: false } });
    await seed("DAILY", "STEAM_PLAY_MINUTES", 30);
    expect(await record("STEAM_PLAY_MINUTES", 20)).toEqual({ updated: 0, completed: 0 });
    expect(await record("STEAM_PARTY", 1)).toEqual({ updated: 0, completed: 0 });
    expect((await rows())[0].progress).toBe(0);
    expect(await db.missionAssignment.count()).toBe(1);
    await db.user.update({ where: { id: userId }, data: { steamPlayXpEnabled: true } });
    // Partage activé : la portée hebdomadaire absente est tirée à la volée (Steam éligible), la mission du jour avance de 20.
    expect((await record("STEAM_PLAY_MINUTES", 20)).updated).toBeGreaterThanOrEqual(1);
    expect((await rows("DAILY"))[0].progress).toBe(20);
  });

  it("membre sans Membership ACTIVE : rien n'est écrit", async () => {
    await seed("DAILY", "CARD_RECYCLED", 2);
    await db.membership.update({ where: { communityId_userId: { communityId, userId } }, data: { status: "REMOVED" } });
    expect(await record("CARD_RECYCLED", 2)).toEqual({ updated: 0, completed: 0 });
    expect((await rows())[0]).toMatchObject({ progress: 0, status: "ACTIVE" });
    const stranger = (await db.user.create({ data: { discordId: "mission-stranger", discordName: "Inconnu" } })).id;
    expect(await record("SESSION_VALIDATED", 1, stranger)).toEqual({ updated: 0, completed: 0 });
    expect(await db.missionAssignment.count({ where: { userId: stranger } })).toBe(0);
  });

  it("isolation par communauté : l'autre communauté n'avance pas", async () => {
    await db.membership.create({ data: { communityId: otherCommunityId, userId, status: "ACTIVE" } });
    await seed("DAILY", "CARD_RECYCLED", 4);
    await seed("DAILY", "CARD_RECYCLED", 4, { cid: otherCommunityId });
    await record("CARD_RECYCLED", 3, userId, communityId);
    const all = await rows();
    expect(all.find(r => r.communityId === communityId)?.progress).toBe(3);
    expect(all.find(r => r.communityId === otherCommunityId)?.progress).toBe(0);
  });

  it("appels concurrents : aucune progression perdue, jamais au-delà de la cible", async () => {
    await seed("DAILY", "CARD_RECYCLED", 8);
    await Promise.all(Array.from({ length: 10 }, () => record("CARD_RECYCLED", 1)));
    expect((await rows())[0]).toMatchObject({ progress: 8, status: "COMPLETED" });
  });

  it("de bout en bout : missions du jour terminées par évènements, puis le coffre donne +1 booster (TCG et missions allumés)", async () => {
    vi.stubEnv("TCG_ENABLED", "true");
    // Sans Steam, TCG allumé, avec des doublons : booster ouvert et recyclage au jour, plus une réserve ; « soirée validée » est hebdomadaire.
    const card = await db.card.create({ data: { code: "e2e-dup", name: "Carte", rarity: "COMMON" } });
    await db.cardInventory.create({ data: { communityId, userId, cardId: card.id, quantity: 6 } });
    const ensured = await svc.ensureMissionsForUser(userId, communityId, MONDAY, { tcgUsable: true });
    expect(ensured).toMatchObject({ ok: true });
    const daily = await db.missionAssignment.findMany({ where: { scope: "DAILY" }, orderBy: { slot: "asc" } });
    expect(daily).toHaveLength(3);
    expect(daily.map(d => d.missionType)).toEqual(expect.arrayContaining(["BOOSTER_OPENED", "CARD_RECYCLED"]));
    expect((await svc.claimDailyChest(userId, communityId, MONDAY, { tcgUsable: true })).ok).toBe(false);
    for (const mission of daily) await record(mission.missionType, mission.target);
    expect((await db.missionAssignment.findMany({ where: { scope: "DAILY" } })).every(r => r.status === "COMPLETED")).toBe(true);
    expect(await svc.claimDailyChest(userId, communityId, MONDAY, { tcgUsable: true })).toEqual({ ok: true, boosters: 1 });
    expect((await svc.claimDailyChest(userId, communityId, MONDAY, { tcgUsable: true })).ok).toBe(false);
    expect(await db.boosterLedger.count({ where: { source: "MISSION_CHEST" } })).toBe(1);
  });
});
