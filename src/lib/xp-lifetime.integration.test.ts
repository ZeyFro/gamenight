import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// E01 : xpLifetime ne baisse jamais ; xpTotal = XP de saison. Niveau et grade reposent sur xpLifetime.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const announceLevelUp = vi.fn();
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: (...args: unknown[]) => announceLevelUp(...args) }));
vi.mock("@/lib/community-announce", () => ({ postToCommunity: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/notifications", () => ({ createNotification: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (TEST_DATABASE_URL && new URL(TEST_DATABASE_URL).hostname !== "127.0.0.1") throw new Error("Postgres local uniquement");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[xp-lifetime] TEST_DATABASE_URL absente : tests Postgres SKIPPÉS.");

describe.skipIf(!TEST_DATABASE_URL)("XP à vie : ne baisse jamais, PostgreSQL", () => {
  let db: import("@prisma/client").PrismaClient;
  let xp: typeof import("./xp-actions");
  let userId: string;
  let communityId: string;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma;
    xp = await import("./xp-actions");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    announceLevelUp.mockReset();
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    await db.$executeRawUnsafe(`TRUNCATE "CommunityMemberCosmetic", "XpEvent", "XpAdjustment", "LevelUpEvent", "XpBet", "SeasonSnapshot", "Season", "CommunityMemberStats", "Membership", "User", "Community" CASCADE`);
    communityId = (await db.community.create({ data: { slug: "lifetime", name: "Lifetime", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "lifetime", discordName: "Lifetime" } })).id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
    (await import("./default-community")).resetDefaultCommunityIdCache();
  });
  const seed = (xpTotal: number, xpBalance: number, xpLifetime: number) => db.communityMemberStats.create({ data: { communityId, userId, xpTotal, xpBalance, xpLifetime } });
  const stats = () => db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } });

  it("un gain positif incrémente xpTotal, xpBalance et xpLifetime du même montant", async () => {
    await seed(100, 40, 300);
    expect(await xp.awardXp(userId, communityId, "VOTE", "g1", 5, { applyStreak: false })).toMatchObject({ awarded: true });
    expect(await stats()).toMatchObject({ xpTotal: 105, xpBalance: 45, xpLifetime: 305 });
  });

  it("la fin de saison remet xpTotal à zéro et laisse xpLifetime, le niveau et le grade intacts", async () => {
    await seed(2_000, 1_500, 2_500);
    const seasons = await import("./seasons");
    await seasons.ensureActiveSeasonExists(communityId);
    await db.season.updateMany({ where: { communityId }, data: { endDate: new Date(0) } });
    await seasons.finalizeSeasonIfDue();
    expect(await stats()).toMatchObject({ xpTotal: 0, xpBalance: 1_500, xpLifetime: 2_500 });
    // Le cliché garde l'XP de saison, mais le niveau et le grade viennent de l'XP à vie (2 500 XP = niveau 8).
    const { levelForXp, rankForLevel } = await import("./xp");
    expect(await db.seasonSnapshot.findFirstOrThrow({ where: { userId } })).toMatchObject({ xp: 2_000, level: levelForXp(2_500), rank: rankForLevel(levelForXp(2_500)).name });
    const member = await (await import("./member-stats")).getMemberStats(userId, communityId);
    expect(levelForXp(member.xpLifetime)).toBe(8);
  });

  it("pénalité d'absence, pari, correction admin et achat boutique ne baissent jamais xpLifetime", async () => {
    await seed(1_000, 1_000, 4_000);
    expect(await xp.applySessionAbsencePenalty(userId, communityId, "abs", 30)).toBe(true);
    expect(await stats()).toMatchObject({ xpTotal: 970, xpLifetime: 4_000 });

    const session = await db.session.create({ data: { communityId, createdById: userId, date: new Date(), status: "SCHEDULED" } });
    const { placeBet, resolveBets } = await import("./xp-bets");
    expect(await placeBet(session.id, userId, userId, 100)).toBe(true);
    expect(await stats()).toMatchObject({ xpTotal: 870, xpBalance: 870, xpLifetime: 4_000 });

    const { applyXpAdjustment } = await import("./admin-xp");
    expect(await applyXpAdjustment({ adminId: "admin", adminName: "Admin", communityId, userId, newXp: 10, expectedOldXp: 870, reason: null })).toMatchObject({ ok: true });
    expect(await stats()).toMatchObject({ xpTotal: 10, xpLifetime: 4_000 });
    expect(await applyXpAdjustment({ adminId: "admin", adminName: "Admin", communityId, userId, newXp: 9_000, expectedOldXp: 10, reason: null })).toMatchObject({ ok: true });
    expect(await stats()).toMatchObject({ xpTotal: 9_000, xpLifetime: 4_000 });

    await db.communityMemberStats.update({ where: { communityId_userId: { communityId, userId } }, data: { xpBalance: 500 } });
    const shop = await import("./xp-shop");
    expect(await shop.buyShopItem(userId, communityId, "title-strategist")).toBe("purchased");
    expect(await stats()).toMatchObject({ xpBalance: 250, xpLifetime: 4_000 });
    await resolveBets(session.id, new Set());
    expect((await stats()).xpLifetime).toBe(4_000);
  });

  it("aucun level-up rejoué après la remise à zéro de saison", async () => {
    // 4 990 XP à vie = niveau 10 (niveau 11 à 5 000) ; la saison repart à 0.
    await seed(4_990, 4_990, 4_990);
    const seasons = await import("./seasons");
    await seasons.ensureActiveSeasonExists(communityId);
    await db.season.updateMany({ where: { communityId }, data: { endDate: new Date(0) } });
    await seasons.finalizeSeasonIfDue();
    expect(await stats()).toMatchObject({ xpTotal: 0, xpLifetime: 4_990 });
    // Gains qui franchiraient un niveau d'XP de SAISON (niveau 2 à 50 XP) mais pas de l'XP à vie : pas de level-up.
    expect(await xp.awardXp(userId, communityId, "VOTE", "post-1", 4, { applyStreak: false })).toEqual({ awarded: true, leveledUp: false });
    expect(await xp.awardXp(userId, communityId, "VOTE", "post-2", 5, { applyStreak: false })).toEqual({ awarded: true, leveledUp: false });
    expect(await db.levelUpEvent.count()).toBe(0);
    expect(announceLevelUp).not.toHaveBeenCalled();
    expect(await stats()).toMatchObject({ xpTotal: 9, xpLifetime: 4_999 });
  });

  it("le franchissement d'un seuil sur xpLifetime annonce un level-up", async () => {
    await seed(0, 0, 4_999);
    expect(await xp.awardXp(userId, communityId, "VOTE", "seuil", 1, { applyStreak: false })).toEqual({ awarded: true, leveledUp: true });
    expect(await db.levelUpEvent.findMany({ select: { level: true } })).toEqual([{ level: 11 }]);
    expect(announceLevelUp).toHaveBeenCalledTimes(1);
  });

  describe("paris : seul le gain net entre dans xpLifetime", () => {
    const betSession = () => db.session.create({ data: { communityId, createdById: userId, date: new Date(), status: "SCHEDULED" } });

    it("pari gagné de N : xpTotal et xpBalance +2N après la mise, xpLifetime +N seulement", async () => {
      await seed(1_000, 1_000, 4_000);
      const session = await betSession();
      const { placeBet, resolveBets } = await import("./xp-bets");
      expect(await placeBet(session.id, userId, userId, 100)).toBe(true);
      expect(await stats()).toMatchObject({ xpTotal: 900, xpBalance: 900, xpLifetime: 4_000 });
      await resolveBets(session.id, new Set([userId]));
      expect(await stats()).toMatchObject({ xpTotal: 1_100, xpBalance: 1_100, xpLifetime: 4_100 });
      // Le ledger garde le paiement complet (2N), seule la colonne xpLifetime est nette.
      expect(await db.xpEvent.findFirstOrThrow({ where: { reason: "XP_BET_WON" } })).toMatchObject({ amount: 200 });
    });

    it("pari perdu : xpLifetime inchangé", async () => {
      await seed(1_000, 1_000, 4_000);
      const session = await betSession();
      const { placeBet, resolveBets } = await import("./xp-bets");
      expect(await placeBet(session.id, userId, userId, 100)).toBe(true);
      await resolveBets(session.id, new Set());
      expect(await stats()).toMatchObject({ xpTotal: 900, xpBalance: 900, xpLifetime: 4_000 });
      expect(await db.xpEvent.count({ where: { reason: "XP_BET_WON" } })).toBe(0);
    });

    it("pas de level-up fantôme : 2× la mise franchirait le niveau 11 (5 000), le gain net non", async () => {
      await seed(1_000, 1_000, 4_850);
      const session = await betSession();
      const { placeBet, resolveBets } = await import("./xp-bets");
      expect(await placeBet(session.id, userId, userId, 100)).toBe(true);
      await resolveBets(session.id, new Set([userId]));
      expect(await stats()).toMatchObject({ xpLifetime: 4_950 });
      expect(await db.levelUpEvent.count()).toBe(0);
      expect(announceLevelUp).not.toHaveBeenCalled();
    });

    it("le gain net peut franchir un niveau : level-up annoncé sur le xpLifetime effectivement crédité", async () => {
      await seed(1_000, 1_000, 4_990);
      const session = await betSession();
      const { placeBet, resolveBets } = await import("./xp-bets");
      expect(await placeBet(session.id, userId, userId, 100)).toBe(true);
      await resolveBets(session.id, new Set([userId]));
      expect(await stats()).toMatchObject({ xpLifetime: 5_090 });
      expect(await db.levelUpEvent.findMany({ select: { level: true } })).toEqual([{ level: 11 }]);
      expect(announceLevelUp).toHaveBeenCalledTimes(1);
    });

    it("les autres sources d'XP ne sont pas touchées : lifetimeDeduction est ignorée hors XP_BET_WON", async () => {
      await seed(100, 100, 300);
      expect(await xp.awardXp(userId, communityId, "VOTE", "ld1", 5, { applyStreak: false, lifetimeDeduction: 5 })).toMatchObject({ awarded: true });
      expect(await stats()).toMatchObject({ xpTotal: 105, xpBalance: 105, xpLifetime: 305 });
    });
  });

  describe("rattrapage de la migration 20261219230000_xp_lifetime", () => {
    const sql = readFileSync(join(process.cwd(), "prisma/migrations/20261219230000_xp_lifetime/migration.sql"), "utf8");
    const backfill = sql.slice(sql.indexOf("UPDATE"));

    it("GREATEST(xpTotal, somme du ledger positif hors correction admin), silencieux", async () => {
      const other = (await db.user.create({ data: { discordId: "lifetime2", discordName: "L2" } })).id;
      const third = (await db.user.create({ data: { discordId: "lifetime3", discordName: "L3" } })).id;
      // A : ledger > xpTotal (saison remise à zéro puis pénalités) ; B : ledger incomplet (xpTotal > ledger) ; C : aucun ledger.
      await db.communityMemberStats.createMany({ data: [
        { communityId, userId, xpTotal: 50, xpBalance: 0 },
        { communityId, userId: other, xpTotal: 900, xpBalance: 0 },
        { communityId, userId: third, xpTotal: 0, xpBalance: 0 },
      ] });
      await db.xpEvent.createMany({ data: [
        { communityId, userId, reason: "PARTICIPATE", sourceId: "a1", amount: 400 },
        { communityId, userId, reason: "VOTE", sourceId: "a2", amount: 100 },
        { communityId, userId, reason: "SESSION_ABSENCE", sourceId: "a3", amount: -30 },
        { communityId, userId, reason: "SHOP_BALANCE_PURCHASE", sourceId: "a4", amount: -250 },
        { communityId, userId, reason: "ADMIN_ADJUSTMENT", sourceId: "a5", amount: 5_000 },
        { communityId, userId: other, reason: "PARTICIPATE", sourceId: "b1", amount: 200 },
      ] });
      const notificationsBefore = await db.notificationEvent.count();
      await db.$executeRawUnsafe(`UPDATE "CommunityMemberStats" SET "xpLifetime" = 0`);
      await db.$executeRawUnsafe(backfill);
      const lifetime = async (id: string) => (await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId: id } } })).xpLifetime;
      expect(await lifetime(userId)).toBe(500);
      expect(await lifetime(other)).toBe(900);
      expect(await lifetime(third)).toBe(0);
      expect(await db.levelUpEvent.count()).toBe(0);
      expect(await db.notificationEvent.count()).toBe(notificationsBefore);
      expect(announceLevelUp).not.toHaveBeenCalled();
    });
  });
});
