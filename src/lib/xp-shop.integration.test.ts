import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn() }));
vi.mock("@/lib/community-announce", () => ({ postToCommunity: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/notifications", () => ({ createNotification: vi.fn() }));

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (TEST_DATABASE_URL && new URL(TEST_DATABASE_URL).hostname !== "127.0.0.1") throw new Error("Postgres local uniquement");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[xp-shop] TEST_DATABASE_URL absente : tests Postgres ignorés.");

describe.skipIf(!TEST_DATABASE_URL)("boutique XP : PostgreSQL", () => {
  let db: import("@prisma/client").PrismaClient;
  let shop: typeof import("./xp-shop");
  let userId: string;
  let communityId: string;

  beforeAll(async () => {
    const { PrismaClient } = await import("@prisma/client");
    db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
    shop = await import("./xp-shop");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    process.env.COMMUNITY_ISOLATION_ENABLED = "true";
    await db.$executeRawUnsafe(`TRUNCATE "CommunityMemberCosmetic", "XpEvent", "CommunityMemberStats", "Membership", "User", "Community" CASCADE`);
    const community = await db.community.create({ data: { slug: "shop", name: "Shop", status: "ACTIVE" } });
    communityId = community.id;
    const user = await db.user.create({ data: { discordId: "shopper", discordName: "Shopper" } });
    userId = user.id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
    await db.communityMemberStats.create({ data: { communityId, userId, xpTotal: 2_000, xpLifetime: 2_000, xpBalance: 2_000 } });
    (await import("./default-community")).resetDefaultCommunityIdCache();
  });

  it("débite une seule fois deux achats concurrents, puis équipe uniquement un objet possédé", async () => {
    const results = await Promise.all([
      shop.buyShopItem(userId, communityId, "title-strategist"),
      shop.buyShopItem(userId, communityId, "title-strategist"),
    ]);
    expect(results.sort()).toEqual(["owned", "purchased"]);
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } })).toMatchObject({ xpTotal: 2_000, xpBalance: 1_750 });
    await shop.buyShopItem(userId, communityId, "color-mint");
    await db.communityMemberCosmetic.create({ data: { communityId, userId, itemId: "frame-nebula" } }); // achat d'avant le retrait des cadres
    expect(await db.xpEvent.aggregate({ where: { userId, reason: "SHOP_BALANCE_PURCHASE" }, _sum: { amount: true } })).toMatchObject({ _sum: { amount: -450 } });
    expect(await shop.equipShopItem(userId, communityId, "TITLE", "title-strategist")).toBe("equipped");
    expect(await shop.equipShopItem(userId, communityId, "FRAME", "frame-nebula")).toBe("equipped");
    expect(await shop.equipShopItem(userId, communityId, "COLOR", "color-mint")).toBe("equipped");
    expect(await shop.equipShopItem(userId, communityId, "FRAME", "frame-solar")).toBe("not_owned");
    expect((await shop.getShopState(userId, communityId)).equipped).toEqual({
      TITLE: "title-strategist",
      FRAME: "frame-nebula",
      COLOR: "color-mint",
    });
    expect(await shop.equipShopItem(userId, communityId, "TITLE", null)).toBe("equipped");
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } })).toMatchObject({ xpTotal: 2_000, xpBalance: 1_550, equippedTitleId: null });
  });

  it("#1078 : un article attribué (droit actif) n'est jamais payé ; un droit révoqué n'empêche pas l'achat", async () => {
    process.env.PROFILE_CUSTOMIZATION_ENABLED = "true";
    try {
      await db.profileEntitlement.create({ data: { communityId, userId, key: "font-arcade", source: "GRANT", startsAt: new Date("2026-01-01T00:00:00Z") } });
      expect(await shop.buyShopItem(userId, communityId, "font-arcade")).toBe("owned");
      expect(await db.xpEvent.count({ where: { userId } })).toBe(0);
      expect(await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } })).toMatchObject({ xpBalance: 2_000 });
      await db.profileEntitlement.updateMany({ where: { userId, key: "font-arcade" }, data: { revokedAt: new Date("2026-02-01T00:00:00Z") } });
      expect(await shop.buyShopItem(userId, communityId, "font-arcade")).toBe("purchased");
    } finally {
      delete process.env.PROFILE_CUSTOMIZATION_ENABLED;
    }
  });

  it("refuse un achat trop cher sans changer le solde ni créer d'inventaire", async () => {
    await db.communityMemberStats.update({ where: { communityId_userId: { communityId, userId } }, data: { xpBalance: 100 } });
    expect(await shop.buyShopItem(userId, communityId, "title-strategist")).toBe("insufficient");
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } })).toMatchObject({ xpTotal: 2_000, xpBalance: 100 });
    expect(await db.communityMemberCosmetic.count({ where: { communityId, userId } })).toBe(0);
    expect(await db.xpEvent.count({ where: { communityId, userId, reason: "SHOP_BALANCE_PURCHASE" } })).toBe(0);
  });

  it("cadres retirés et auras : aucun achat en boutique permanente, rien n'est débité ; l'acheteur d'hier équipe toujours son cadre", async () => {
    process.env.PROFILE_CUSTOMIZATION_ENABLED = "true";
    try {
      for (const id of ["frame-nebula", "frame-solar", "frame-pulse", "frame-orbit", "aura-aube", "aura-singularite"]) expect(await shop.buyShopItem(userId, communityId, id), id).toBe("invalid");
    } finally {
      delete process.env.PROFILE_CUSTOMIZATION_ENABLED;
    }
    expect(await db.xpEvent.count({ where: { userId } })).toBe(0);
    await db.communityMemberCosmetic.create({ data: { communityId, userId, itemId: "frame-solar" } });
    expect(await shop.equipShopItem(userId, communityId, "FRAME", "frame-solar")).toBe("equipped");
    expect((await shop.getEquippedShopItems(userId, communityId)).FRAME).toMatchObject({ id: "frame-solar", value: "#d4ef80" });
  });

  it("refuse de dépenser le solde d'une autre communauté", async () => {
    const other = await db.community.create({ data: { slug: "other-shop", name: "Other Shop", status: "ACTIVE" } });
    expect(await shop.buyShopItem(userId, other.id, "title-strategist")).toBe("unavailable");
    expect(await db.communityMemberCosmetic.count()).toBe(0);
  });

  it("refuse achat et équipement quand la communauté est suspendue", async () => {
    await shop.buyShopItem(userId, communityId, "title-strategist");
    await db.community.update({ where: { id: communityId }, data: { status: "SUSPENDED" } });
    expect(await shop.buyShopItem(userId, communityId, "color-ice")).toBe("unavailable");
    expect(await shop.equipShopItem(userId, communityId, "TITLE", "title-strategist")).toBe("unavailable");
    expect(await stats()).toMatchObject({ xpTotal: 2_000, xpBalance: 1_750, equippedTitleId: null });
  });

  const stats = () => db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } });

  it("deux achats différents concurrents ne peuvent pas dépenser deux fois le même solde", async () => {
    await db.communityMemberStats.update({ where: { communityId_userId: { communityId, userId } }, data: { xpBalance: 400 } });
    const results = await Promise.all([
      shop.buyShopItem(userId, communityId, "title-strategist"),
      shop.buyShopItem(userId, communityId, "color-mint"),
    ]);
    expect(results.sort()).toEqual(["insufficient", "purchased"]);
    expect([200, 150]).toContain((await stats()).xpBalance);
    expect((await stats()).xpTotal).toBe(2_000);
    expect(await db.communityMemberCosmetic.count()).toBe(1);
  });

  it("deux achats parallèles pour un solde unique : exactement un débit, un refus propre, un événement, un objet", async () => {
    await db.communityMemberStats.update({ where: { communityId_userId: { communityId, userId } }, data: { xpBalance: 200 } });
    const results = await Promise.all([
      shop.buyShopItem(userId, communityId, "color-mint"),
      shop.buyShopItem(userId, communityId, "color-coral"),
    ]);
    expect(results.sort()).toEqual(["insufficient", "purchased"]);
    expect(await stats()).toMatchObject({ xpTotal: 2_000, xpBalance: 0 });
    expect(await db.xpEvent.findMany({ where: { userId, reason: "SHOP_BALANCE_PURCHASE" } })).toHaveLength(1);
    expect(await db.communityMemberCosmetic.count({ where: { communityId, userId } })).toBe(1);
  });

  it("rafale d'achats : le solde ne devient jamais négatif et reste égal à la somme du ledger", async () => {
    await db.communityMemberStats.update({ where: { communityId_userId: { communityId, userId } }, data: { xpBalance: 700 } });
    const ids = ["title-strategist", "title-night-owl", "color-mint", "color-coral", "color-ice"];
    const results = await Promise.all(ids.map((id) => shop.buyShopItem(userId, communityId, id)));
    const bought = results.filter((r) => r === "purchased").length;
    const spent = (await db.xpEvent.aggregate({ where: { userId, reason: "SHOP_BALANCE_PURCHASE" }, _sum: { amount: true } }))._sum.amount ?? 0;
    expect(bought).toBeGreaterThan(0);
    expect(results.every((r) => r === "purchased" || r === "insufficient")).toBe(true);
    expect(await db.xpEvent.count({ where: { userId, reason: "SHOP_BALANCE_PURCHASE" } })).toBe(bought);
    expect(await db.communityMemberCosmetic.count({ where: { communityId, userId } })).toBe(bought);
    expect(spent).toBeLessThan(0);
    const after = await stats();
    expect(after.xpBalance).toBe(700 + spent);
    expect(after.xpBalance).toBeGreaterThanOrEqual(0);
    expect(after.xpTotal).toBe(2_000);
  });

  it("filet de la base : même un débit applicatif défaillant ne peut pas rendre xpBalance négatif (CHECK)", async () => {
    await db.communityMemberStats.update({ where: { communityId_userId: { communityId, userId } }, data: { xpBalance: 100 } });
    await expect(db.communityMemberStats.update({ where: { communityId_userId: { communityId, userId } }, data: { xpBalance: { decrement: 250 } } }))
      .rejects.toThrow(/xpBalance_nonnegative/);
    expect(await stats()).toMatchObject({ xpTotal: 2_000, xpBalance: 100 });
  });

  it("gain et achat simultanés conservent le crédit des deux compteurs", async () => {
    const { awardXp } = await import("./xp-actions");
    await Promise.all([
      awardXp(userId, communityId, "VOTE", "vote-concurrent", 100, { applyStreak: false }),
      shop.buyShopItem(userId, communityId, "title-strategist"),
    ]);
    expect(await stats()).toMatchObject({ xpTotal: 2_100, xpBalance: 1_850 });
    expect(await awardXp(userId, communityId, "VOTE", "vote-concurrent", 100)).toMatchObject({ awarded: false });
    expect(await stats()).toMatchObject({ xpTotal: 2_100, xpBalance: 1_850 });
  });

  it("les backfills Steam et badges créditent les deux compteurs sans doublon", async () => {
    const defaultId = await (await import("./default-community")).getDefaultCommunityId();
    await db.membership.create({ data: { userId, communityId: defaultId, status: "ACTIVE" } });
    await db.user.update({ where: { id: userId }, data: { steamId64: "76561197960287930" } });
    await db.badge.create({ data: { name: "Départ", icon: "B", description: "Présence", category: "ENGAGEMENT", rarity: "COMMON", modifiedById: userId, criteria: { type: "STREAK_DAYS", count: 0 }, xpReward: 10 } });
    const { backfillXp } = await import("./backfill-xp");
    const { backfillBadges } = await import("./backfill-badges");
    for (let attempt = 0; attempt < 2; attempt++) { await backfillXp(); await backfillBadges(); }
    const { XP_AMOUNTS } = await import("./xp");
    const expected = XP_AMOUNTS.STEAM_LINK_FIRST + 10;
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId: defaultId, userId } } })).toMatchObject({ xpTotal: expected, xpBalance: expected });
    expect(await db.xpEvent.count({ where: { communityId: defaultId, userId } })).toBe(2);
    expect(await stats()).toMatchObject({ xpTotal: 2_000, xpBalance: 2_000 });
  });

  it("les classements global et par période conservent la progression après achat", async () => {
    await db.xpEvent.create({ data: { communityId, userId, reason: "VOTE", sourceId: "initial", amount: 2_000 } });
    await shop.buyShopItem(userId, communityId, "title-strategist");
    const { getScoreboard } = await import("./scoreboard");
    for (const period of ["global", "week", "month"] as const) {
      expect((await getScoreboard(period, { communityId })).find((entry) => entry.userId === userId)).toMatchObject({ periodXp: 2_000, level: 7 });
    }
  });

  it("la pénalité garde son montant de progression et plafonne le solde sans dette", async () => {
    await db.communityMemberStats.update({ where: { communityId_userId: { communityId, userId } }, data: { xpBalance: 2 } });
    const { applySessionAbsencePenalty } = await import("./xp-actions");
    expect(await applySessionAbsencePenalty(userId, communityId, "absent", 10)).toBe(true);
    expect(await stats()).toMatchObject({ xpTotal: 1_990, xpBalance: 0 });
    expect(await applySessionAbsencePenalty(userId, communityId, "absent", 10)).toBe(false);
    expect(await stats()).toMatchObject({ xpTotal: 1_990, xpBalance: 0 });
  });

  it("les paris utilisent le solde, tout en conservant leur effet historique sur la progression", async () => {
    await db.communityMemberStats.update({ where: { communityId_userId: { communityId, userId } }, data: { xpBalance: 100 } });
    const session = await db.session.create({ data: { communityId, createdById: userId, date: new Date(), status: "SCHEDULED" } });
    const { placeBet } = await import("./xp-bets");
    expect(await placeBet(session.id, userId, userId, 60)).toBe(false);
    expect(await stats()).toMatchObject({ xpTotal: 2_000, xpBalance: 100 });
    expect(await placeBet(session.id, userId, userId, 50)).toBe(true);
    expect(await stats()).toMatchObject({ xpTotal: 1_950, xpBalance: 50 });
  });

  it("le reset photographie la progression, remet xpTotal à zéro et conserve le solde et les objets (décision A)", async () => {
    await shop.buyShopItem(userId, communityId, "title-strategist");
    await shop.equipShopItem(userId, communityId, "TITLE", "title-strategist");
    const seasons = await import("./seasons");
    await seasons.ensureActiveSeasonExists(communityId);
    await db.season.updateMany({ where: { communityId }, data: { endDate: new Date(0) } });
    await seasons.finalizeSeasonIfDue();
    expect(await db.seasonSnapshot.findFirstOrThrow({ where: { userId } })).toMatchObject({ xp: 2_000, level: 7 });
    // Solde conservé : 2 000 moins les 250 de l'achat. Seule la progression de saison repart à zéro.
    expect(await stats()).toMatchObject({ xpTotal: 0, xpBalance: 1_750, equippedTitleId: "title-strategist" });
    expect((await shop.getShopState(userId, communityId)).ownedIds.has("title-strategist")).toBe(true);
    // Les gains suivants créditent les deux compteurs ; le solde conservé reste dépensable.
    const { awardXp } = await import("./xp-actions");
    expect((await awardXp(userId, communityId, "VOTE", "post-reset-gain", 30, { applyStreak: false })).awarded).toBe(true);
    expect(await stats()).toMatchObject({ xpTotal: 30, xpBalance: 1_780 });
    expect(await shop.buyShopItem(userId, communityId, "color-ice")).toBe("purchased");
    expect(await stats()).toMatchObject({ xpTotal: 30 });
  });
});
