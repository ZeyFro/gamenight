import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
const announceLevelUp = vi.hoisted(() => vi.fn());
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp }));

if (!TEST_DATABASE_URL) console.warn("[pass-saison] Postgres local absent : intégrations SKIPPÉES.");

// Saison 2 · 1er avril → 1er juillet 2027 (minuit de Paris, soit 22 h UTC la veille).
const START = new Date("2027-03-31T22:00:00Z");
const END = new Date("2027-06-30T22:00:00Z");
const DURING = new Date("2027-05-10T12:00:00Z");
const AFTER = new Date("2027-07-02T12:00:00Z");
const ms = (date: Date, delta: number) => new Date(date.getTime() + delta);

describe.skipIf(!TEST_DATABASE_URL)("pass de saison (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./service");
  let settlement: typeof import("./settlement");
  let communityId: string;
  let otherId: string;
  let userId: string;
  let mateId: string;
  let sequence = 0;
  const later = () => new Date(Date.now() + 60_000);

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./service");
    settlement = await import("./settlement");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    vi.stubEnv("SEASON_PASS_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("MISSIONS_ENABLED", "");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    announceLevelUp.mockClear();
    await db.$executeRawUnsafe('TRUNCATE "SeasonPassSeason", "Community", "User" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    userId = await member("joueur");
    mateId = await member("equipier");
  }, 30_000);

  async function member(name: string) {
    const { id } = await db.user.create({ data: { discordId: "pass-" + name, discordName: name } });
    await db.membership.createMany({ data: [communityId, otherId].map((cid) => ({ communityId: cid, userId: id, status: "ACTIVE" as const })) });
    return id;
  }
  const mission = (scope: "DAILY" | "WEEKLY", completedAt: Date | null, cid = communityId) => db.missionAssignment.create({
    data: { communityId: cid, userId, scope, periodKey: "p" + sequence++, slot: 0, missionType: "TEST", target: 1, status: completedAt ? "COMPLETED" : "ACTIVE", completedAt },
  });
  const bonus = (createdAt: Date, uid = userId, sourceId = "s" + sequence++, cid = communityId) =>
    db.xpEvent.create({ data: { communityId: cid, userId: uid, reason: "SESSION_VALIDATED_BONUS", sourceId, amount: 1, createdAt } });
  /** 30 points par palier au printemps : une mission de la semaine en vaut un. */
  const reach = (tier: number, uid = userId, cid = communityId) => db.missionAssignment.createMany({
    data: Array.from({ length: tier }, () => ({
      communityId: cid, userId: uid, scope: "WEEKLY" as const, periodKey: "p" + sequence++, slot: 0, missionType: "TEST", target: 1, status: "COMPLETED" as const, completedAt: DURING,
    })),
  });
  async function floors(rewardFloors: number, rewardedAt: Date, team?: { userId: string; rewardedAt: Date | null }[]) {
    const definition = await db.towerChallengeDefinition.upsert({
      where: { id: "pass-def-" + communityId }, update: {},
      create: { id: "pass-def-" + communityId, communityId, title: "Défi", instructions: "Consigne", rewardFloors: 1 },
    });
    let teamId: string | null = null;
    if (team) {
      const game = await db.game.create({ data: { name: "Jeu " + sequence++, source: "MANUAL", addedById: userId } });
      teamId = (await db.communityTeam.create({ data: { communityId, gameId: game.id, createdById: userId, name: "Équipe " + sequence++, description: "Test", platform: "PC", maxMembers: 4 } })).id;
    }
    const attempt = await db.towerChallengeAttempt.create({
      data: { communityId, userId, teamId, definitionId: definition.id, requestKey: "k" + sequence++, title: "Défi", instructions: "Consigne", rewardFloors, status: "APPROVED", assignedAt: START, expiresAt: ms(START, 48 * 60 * 60_000), rewardedAt },
    });
    if (team) await db.towerChallengeAttemptParticipant.createMany({ data: team.map((row) => ({ communityId, attemptId: attempt.id, ...row })) });
  }

  async function read(uid = userId, now = DURING, cid = communityId) {
    const screen = await svc.readSeasonPass({ userId: uid, communityId: cid }, now);
    if (screen.state !== "ok") throw new Error(screen.state);
    return screen;
  }
  const claim = (tier: number, now = DURING, uid = userId, cid = communityId) => svc.claimSeasonPassTier({ userId: uid, communityId: cid }, tier, now);
  const settle = (now = AFTER, deadline = later()) => settlement.settleSeasonPasses(deadline, now);
  const boosters = async (uid = userId, cid = communityId) => (await db.boosterBalance.aggregate({ where: { userId: uid, communityId: cid }, _sum: { count: true } }))._sum.count ?? 0;
  const xpGains = (uid = userId) => db.xpEvent.findMany({ where: { userId: uid, reason: "SEASON_PASS" }, select: { amount: true } });
  const claims = (uid = userId) => db.seasonPassClaim.findMany({ where: { userId: uid }, orderBy: { tier: "asc" } });

  it("éteint : ni lecture, ni récupération, ni attribution, aucune ligne écrite", async () => {
    await reach(30);
    vi.stubEnv("SEASON_PASS_ENABLED", "");
    expect(await svc.readSeasonPass({ userId, communityId }, DURING)).toEqual({ state: "disabled" });
    expect(await claim(1)).toEqual({ status: "disabled" });
    expect(await settle(DURING)).toEqual({ granted: 0, failed: 0, complete: true });
    expect([await db.seasonPassClaim.count(), await db.seasonPassSeason.count()]).toEqual([0, 0]);
  });

  it("compte missions, soirées et étages de la saison seulement (début inclus, fin exclue)", async () => {
    for (const at of [ms(START, -1), START, ms(END, -1), END]) {
      await mission("DAILY", at);
      await mission("WEEKLY", at);
      await bonus(at);
      await floors(1, at);
    }
    await mission("DAILY", null);
    await floors(3, DURING, [{ userId, rewardedAt: DURING }, { userId: mateId, rewardedAt: null }]);
    const screen = await read();
    expect(screen.season).toMatchObject({ startAt: START, endAt: END });
    expect(screen.activity).toEqual({ dailyMissions: 2, weeklyMissions: 2, validatedSessions: 2, floors: 5 });
    expect([screen.points, screen.tier]).toEqual([260, 8]);
    expect(screen.tiers[29].pointsRequired).toBe(900);
    // Ce qui est daté de la fin du printemps (100 points) compte pour l'été, à 20 points par palier.
    await mission("WEEKLY", AFTER);
    const summer = await read(userId, AFTER);
    expect([summer.points, summer.tier, summer.tiers[29].pointsRequired]).toEqual([130, 6, 600]);
    expect((await read(mateId)).points).toBe(0);
  });

  it("saison 1 : une soirée validée avant le bonus R04 compte une fois, jamais « Jouer maintenant » ni une soirée à un seul joueur", async () => {
    const at = new Date("2026-12-05T20:00:00Z");
    const session = () => db.session.create({ data: { date: at, createdById: userId, communityId } });
    const present = (sourceId: string, uid: string, createdAt = at) => db.xpEvent.create({ data: { communityId, userId: uid, reason: "PARTICIPATE", sourceId, amount: 1, createdAt } });
    const [duo, alone, both, tooEarly] = [await session(), await session(), await session(), await session()];
    for (const uid of [userId, mateId]) {
      await present(duo.id, uid);
      await present(both.id, uid);
      await present("jouer-maintenant", uid);
      await present(tooEarly.id, uid, new Date("2026-11-30T20:00:00Z"));
    }
    await present(alone.id, userId);
    await bonus(new Date("2026-12-20T21:00:00Z"), userId, both.id);
    const january = new Date("2027-01-04T12:00:00Z");
    expect((await read(userId, january)).activity.validatedSessions).toBe(2);
    expect((await read(mateId, january)).activity.validatedSessions).toBe(2);
  });

  it("récupère un booster, des fragments et de l'XP, chacun une seule fois", async () => {
    await reach(3);
    expect(await claim(1)).toEqual({ status: "claimed", reward: { kind: "BOOSTER", amount: 1 } });
    expect(await claim(2)).toEqual({ status: "claimed", reward: { kind: "FRAGMENTS", amount: 10, rarity: "COMMON" } });
    expect(await claim(3)).toEqual({ status: "claimed", reward: { kind: "XP", amount: 50 } });
    for (const tier of [1, 2, 3]) expect(await claim(tier)).toEqual({ status: "already_claimed" });
    expect(await boosters()).toBe(1);
    expect(await db.fragmentBalance.findMany({ where: { userId }, select: { rarity: true, amount: true } })).toEqual([{ rarity: "COMMON", amount: 10 }]);
    expect(await xpGains()).toEqual([{ amount: 50 }]);
    expect((await db.communityMemberStats.findFirstOrThrow({ where: { userId, communityId } })).xpBalance).toBe(50);
    expect((await claims()).map(({ tier, kind, amount, rarity, automatic }) => [tier, kind, amount, rarity, automatic]))
      .toEqual([[1, "BOOSTER", 1, null, false], [2, "FRAGMENTS", 10, "COMMON", false], [3, "XP", 50, null, false]]);
    expect((await read()).tiers.slice(0, 4).map(({ state }) => state)).toEqual(["CLAIMED", "CLAIMED", "CLAIMED", "LOCKED"]);
  });

  it("bonus Booster : le message porte le montant réellement versé (55, pas 50)", async () => {
    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "true");
    await db.boosterSupport.create({ data: { communityId, userId, discordId: "100000000000000001", boosting: true, checkedAt: DURING } });
    await reach(8);
    expect(await claim(3)).toEqual({ status: "claimed", reward: { kind: "XP", amount: 55 } });
    const all = await svc.claimReachedSeasonPassTiers({ userId, communityId }, DURING);
    expect(all.filter(({ kind }) => kind === "XP")).toEqual([{ kind: "XP", amount: 55 }]);
    expect(await xpGains()).toEqual([{ amount: 55 }, { amount: 55 }]);
    vi.unstubAllEnvs();
  });

  it("clics simultanés : une seule récompense", async () => {
    await reach(3);
    for (const tier of [1, 3]) {
      const results = await Promise.all(Array.from({ length: 5 }, () => claim(tier)));
      expect(results.filter(({ status }) => status === "claimed")).toHaveLength(1);
    }
    expect(await boosters()).toBe(1);
    expect(await xpGains()).toHaveLength(1);
  });

  it("XP versée puis coupure avant le registre : reprise sans double gain", async () => {
    await reach(3);
    await claim(3);
    await db.seasonPassClaim.deleteMany({ where: { userId } });
    expect((await claim(3)).status).toBe("claimed");
    expect(await xpGains()).toHaveLength(1);
  });

  it("refus : palier inconnu, pas assez de points, cosmétique, cartes fermées, membre parti", async () => {
    await reach(10);
    for (const tier of [0, 31, 1.5]) expect(await claim(tier)).toEqual({ status: "invalid" });
    expect(await claim(11)).toEqual({ status: "locked" });
    expect(await claim(10)).toEqual({ status: "blocked" });
    vi.stubEnv("TCG_ENABLED", "");
    expect(await claim(1)).toEqual({ status: "blocked" });
    expect((await claim(3)).status).toBe("claimed");
    await db.membership.updateMany({ where: { userId, communityId }, data: { status: "REMOVED" } });
    expect(await claim(8)).toEqual({ status: "not_member" });
    expect(await svc.readSeasonPass({ userId, communityId }, DURING)).toEqual({ state: "not_member" });
    expect(await claims()).toHaveLength(1);
  });

  it("saison 1 : cosmétiques donnés une fois, même en cinq clics, sur ce serveur seulement ; bloqués si la personnalisation est éteinte", async () => {
    const january = new Date("2027-01-10T12:00:00Z");
    await db.missionAssignment.createMany({ data: Array.from({ length: 30 }, () => ({
      communityId, userId, scope: "WEEKLY" as const, periodKey: "p" + sequence++, slot: 0, missionType: "TEST", target: 1, status: "COMPLETED" as const, completedAt: january,
    })) });
    expect(await claim(10, january)).toEqual({ status: "blocked" });
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    const results = await Promise.all(Array.from({ length: 5 }, () => claim(10, january)));
    expect(results.filter(({ status }) => status === "claimed")).toEqual([{ status: "claimed", reward: { kind: "COSMETIC", itemId: "aura-compagnon" } }]);
    await settle(january);
    await settle(new Date("2027-04-02T12:00:00Z"));
    const rights = await db.profileEntitlement.findMany({ orderBy: { key: "asc" }, select: { key: true, source: true, communityId: true, userId: true } });
    expect(rights).toEqual(["aura-comete", "aura-compagnon", "fx-confetti"].map((key) => ({ key, source: "EARNED", communityId, userId })));
    expect((await claims()).filter(({ kind }) => kind === "COSMETIC").map(({ tier, amount, automatic }) => [tier, amount, automatic])).toEqual([[10, 1, false], [20, 1, true], [30, 1, true]]);
    expect(await claim(10)).toEqual({ status: "blocked" }); // saison 2 : cosmétique pas encore choisi
  }, 30_000);

  it("deux serveurs : points et récompenses séparés, XP du même palier dans chacun", async () => {
    await reach(3);
    expect((await read(userId, DURING, otherId)).points).toBe(0);
    expect(await claim(1, DURING, userId, otherId)).toEqual({ status: "locked" });
    await reach(3, userId, otherId);
    await claim(3);
    expect((await claim(3, DURING, userId, otherId)).status).toBe("claimed");
    expect(await xpGains()).toHaveLength(2);
    expect(await boosters(userId, otherId)).toBe(0);
  });

  it("fin de saison : donne le reste une seule fois, sans message Discord, et laisse les cosmétiques bloqués", async () => {
    await settle(DURING);
    await reach(12);
    await reach(2, mateId);
    await claim(1);
    // La saison vient de finir : une heure de marge avant l'attribution.
    expect((await settle(ms(END, 59 * 60_000))).granted).toBe(0);
    // Paliers 2 à 12 sauf le cosmétique du palier 10 (10 récompenses), et 2 pour l'équipier.
    expect(await settle()).toEqual({ granted: 12, failed: 0, complete: true });
    expect((await claims()).map(({ tier, automatic }) => [tier, automatic]))
      .toEqual([[1, false], ...[2, 3, 4, 5, 6, 7, 8, 9, 11, 12].map((tier) => [tier, true])]);
    expect(await boosters()).toBe(5);
    expect(await xpGains()).toHaveLength(2);
    expect(await boosters(mateId)).toBe(1);
    expect(announceLevelUp).not.toHaveBeenCalled();
    const { settledTiers } = await db.seasonPassSeason.findUniqueOrThrow({ where: { communityId_seasonStartAt: { communityId, seasonStartAt: START } } });
    expect(settledTiers).toHaveLength(27);
    expect([10, 20, 30].some((tier) => settledTiers.includes(tier))).toBe(false);
    expect((await settle()).granted).toBe(0);
  });

  it("saison finie avant l'allumage : rien n'est distribué", async () => {
    await reach(5);
    await settle();
    expect((await settle()).granted).toBe(0);
    expect(await claims()).toEqual([]);
    expect(await db.seasonPassSeason.count({ where: { seasonStartAt: START } })).toBe(0);
  });

  it("cartes fermées à la fin : l'XP est donnée, boosters et fragments le sont à l'ouverture", async () => {
    await settle(DURING);
    await reach(4);
    vi.stubEnv("TCG_ENABLED", "");
    expect((await settle()).granted).toBe(1);
    vi.stubEnv("TCG_ENABLED", "true");
    expect((await settle()).granted).toBe(3);
    expect([await boosters(), (await xpGains()).length]).toEqual([2, 1]);
  });

  it("délai atteint : rien n'est noté terminé, le passage suivant finit", async () => {
    await settle(DURING);
    await reach(2);
    expect(await settle(AFTER, new Date(0))).toEqual({ granted: 0, failed: 0, complete: false });
    expect(await settle()).toEqual({ granted: 2, failed: 0, complete: true });
  });

  it("membre parti : ne reçoit rien et ne bloque pas les autres", async () => {
    await settle(DURING);
    await reach(3);
    await reach(1, mateId);
    await db.membership.updateMany({ where: { userId, communityId }, data: { status: "REMOVED" } });
    expect(await settle()).toEqual({ granted: 1, failed: 0, complete: true });
    expect(await claims()).toEqual([]);
    expect(await xpGains()).toEqual([]);
  });
});
