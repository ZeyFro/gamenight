import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createNotification: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} };
  if (new URL(TEST_DATABASE_URL).hostname !== "127.0.0.1") throw new Error("Postgres local uniquement");
  return { prisma: new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) };
});

if (!TEST_DATABASE_URL) console.warn("[shop-purchase] Postgres local absent : intégrations SKIPPÉES.");

// Prix FICTIFS : propres à ce test, jamais ceux d'un futur catalogue.
const NOW = new Date("2026-12-22T10:00:00Z"); // 2026-W52, aperçu 2026-W53
const PRICE = 130;

describe.skipIf(!TEST_DATABASE_URL)("boutique tournante : achat (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./purchase-service");
  let inv: typeof import("./inventory-service");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  let otherUserId: string;
  let offerId: string;
  let nextOfferId: string;
  const key = (c = communityId, u = userId) => ({ communityId_userId: { communityId: c, userId: u } });

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./purchase-service");
    inv = await import("./inventory-service");
  });
  afterAll(async () => { await db?.$disconnect(); });

  beforeEach(async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    process.env.COMMUNITY_ISOLATION_ENABLED = "true";
    await db.$executeRawUnsafe(`TRUNCATE "ShopPurchase", "ShopOffer", "ProfileEntitlement", "CommunityMemberCosmetic", "XpEvent", "CommunityMemberStats", "Membership", "User", "Community" CASCADE`);
    communityId = (await db.community.create({ data: { slug: "shop-b", name: "Shop B", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "shop-b2", name: "Shop B2", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "shop-b-1", discordName: "Un" } })).id;
    otherUserId = (await db.user.create({ data: { discordId: "shop-b-2", discordName: "Deux" } })).id;
    for (const c of [communityId, otherCommunityId]) {
      await db.membership.create({ data: { communityId: c, userId, status: "ACTIVE" } });
      await db.communityMemberStats.create({ data: { communityId: c, userId, xpTotal: 900, xpLifetime: 1_200, xpBalance: 500 } });
    }
    offerId = (await db.shopOffer.create({ data: { weekKey: "2026-W52", kind: "COSMETIC", itemId: "title-strategist", priceXp: PRICE, position: 0 } })).id;
    nextOfferId = (await db.shopOffer.create({ data: { weekKey: "2026-W53", kind: "COSMETIC", itemId: "frame-nebula", priceXp: PRICE, position: 0 } })).id;
    (await import("../default-community")).resetDefaultCommunityIdCache();
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  const ledgerSum = async (c = communityId, u = userId) => (await db.xpEvent.aggregate({ where: { communityId: c, userId: u, reason: "SHOP_BALANCE_PURCHASE" }, _sum: { amount: true } }))._sum.amount ?? 0;

  it("achat : xpBalance seul baisse (xpTotal et xpLifetime inchangés), ledger au sourceId stable, ligne d'achat et cosmétique", async () => {
    expect(await svc.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("purchased");
    const stats = await db.communityMemberStats.findUniqueOrThrow({ where: key() });
    expect(stats.xpTotal).toBe(900);
    expect(stats.xpLifetime).toBe(1_200);
    expect(stats.xpBalance).toBe(500 - PRICE);
    const events = await db.xpEvent.findMany({ where: { communityId, userId, reason: "SHOP_BALANCE_PURCHASE" } });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ sourceId: "shop-offer:2026-W52:title-strategist", amount: -PRICE });
    expect(500 + (await ledgerSum())).toBe(stats.xpBalance); // solde = départ + somme du ledger
    expect(await db.shopPurchase.findMany({ where: { communityId, userId } })).toMatchObject([{ weekKey: "2026-W52", offerId, kind: "COSMETIC", itemId: "title-strategist", priceXp: PRICE }]);
    expect(await db.communityMemberCosmetic.count({ where: { communityId, userId, itemId: "title-strategist" } })).toBe(1);
  });

  it("le prix payé est celui de la base à l'instant de l'achat", async () => {
    await db.shopOffer.update({ where: { id: offerId }, data: { priceXp: 77 } });
    expect(await svc.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("purchased");
    expect((await db.communityMemberStats.findUniqueOrThrow({ where: key() })).xpBalance).toBe(423);
    expect((await db.shopPurchase.findFirstOrThrow({ where: { userId } })).priceXp).toBe(77);
  });

  it("deux achats concurrents : un seul débit, une seule ligne d'achat, un seul cosmétique", async () => {
    const results = await Promise.all([
      svc.purchaseShopOffer(userId, communityId, offerId, NOW),
      svc.purchaseShopOffer(userId, communityId, offerId, NOW),
      svc.purchaseShopOffer(userId, communityId, offerId, NOW),
    ]);
    expect(results.filter((r) => r === "purchased")).toHaveLength(1);
    expect(results.filter((r) => r === "already_owned")).toHaveLength(2);
    expect((await db.communityMemberStats.findUniqueOrThrow({ where: key() })).xpBalance).toBe(500 - PRICE);
    expect(await db.shopPurchase.count({ where: { userId } })).toBe(1);
    expect(await db.communityMemberCosmetic.count({ where: { userId } })).toBe(1);
    expect(await db.xpEvent.count({ where: { userId, reason: "SHOP_BALANCE_PURCHASE" } })).toBe(1);
  });

  it("achat rejoué : « already_owned », aucun second débit", async () => {
    expect(await svc.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("purchased");
    expect(await svc.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("already_owned");
    expect((await db.communityMemberStats.findUniqueOrThrow({ where: key() })).xpBalance).toBe(500 - PRICE);
  });

  it("l'UNIQUE (communauté, membre, semaine, article) refuse un second achat même hors service", async () => {
    await svc.purchaseShopOffer(userId, communityId, offerId, NOW);
    await expect(db.shopPurchase.create({ data: { communityId, userId, weekKey: "2026-W52", offerId, kind: "COSMETIC", itemId: "title-strategist", priceXp: PRICE } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("solde insuffisant : aucune écriture (stats, ledger, achat, cosmétique)", async () => {
    await db.shopOffer.update({ where: { id: offerId }, data: { priceXp: 501 } });
    expect(await svc.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("insufficient");
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ xpTotal: 900, xpLifetime: 1_200, xpBalance: 500 });
    expect(await db.xpEvent.count({ where: { userId } })).toBe(0);
    expect(await db.shopPurchase.count()).toBe(0);
    expect(await db.communityMemberCosmetic.count()).toBe(0);
  });

  it("le solde exact suffit et ne devient jamais négatif", async () => {
    await db.shopOffer.update({ where: { id: offerId }, data: { priceXp: 500 } });
    expect(await svc.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("purchased");
    expect((await db.communityMemberStats.findUniqueOrThrow({ where: key() })).xpBalance).toBe(0);
  });

  it("offre de la semaine suivante (aperçu) refusée sans écriture ; achetable quand la semaine arrive", async () => {
    expect(await svc.purchaseShopOffer(userId, communityId, nextOfferId, NOW)).toBe("not_current");
    expect(await db.shopPurchase.count()).toBe(0);
    expect((await db.communityMemberStats.findUniqueOrThrow({ where: key() })).xpBalance).toBe(500);
    expect(await svc.purchaseShopOffer(userId, communityId, nextOfferId, new Date("2026-12-28T09:00:00Z"))).toBe("purchased");
  });

  it("communauté isolée : l'achat de l'une ne touche ni le solde ni l'inventaire de l'autre ; un non-membre est refusé", async () => {
    expect(await svc.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("purchased");
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key(otherCommunityId) })).toMatchObject({ xpBalance: 500 });
    expect(await db.communityMemberCosmetic.count({ where: { communityId: otherCommunityId } })).toBe(0);
    expect(await db.shopPurchase.count({ where: { communityId: otherCommunityId } })).toBe(0);
    expect(await svc.purchaseShopOffer(userId, otherCommunityId, offerId, NOW)).toBe("purchased"); // l'autre communauté achète à son tour
    expect(await svc.purchaseShopOffer(otherUserId, communityId, offerId, NOW)).toBe("invalid"); // pas membre
    expect(await db.communityMemberStats.count({ where: { userId: otherUserId } })).toBe(0);
  });

  it("déjà possédé (cosmétique déjà acheté en boutique permanente, ou gagné/attribué) : sans débit", async () => {
    await db.communityMemberCosmetic.create({ data: { communityId, userId, itemId: "title-strategist" } });
    expect(await svc.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("already_owned");
    await db.profileEntitlement.create({ data: { communityId, userId, key: "name-aurora", source: "GRANT", startsAt: new Date("2026-01-01T00:00:00Z") } });
    const granted = await db.shopOffer.create({ data: { weekKey: "2026-W52", kind: "COSMETIC", itemId: "name-aurora", priceXp: PRICE, position: 1 } });
    expect(await svc.purchaseShopOffer(userId, communityId, granted.id, NOW)).toBe("already_owned");
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ xpBalance: 500 });
    expect(await db.xpEvent.count({ where: { userId } })).toBe(0);
    expect(await db.shopPurchase.count()).toBe(0);
  });

  it("bannière : refusée même avec une offre en base, sans débit, possédée ou non", async () => {
    const banner = await db.shopOffer.create({ data: { weekKey: "2026-W52", kind: "COSMETIC", itemId: "banner-aurora", priceXp: PRICE, position: 1 } });
    expect(await svc.purchaseShopOffer(userId, communityId, banner.id, NOW)).toBe("invalid");
    await db.communityMemberCosmetic.create({ data: { communityId, userId, itemId: "banner-aurora" } });
    expect(await svc.purchaseShopOffer(userId, communityId, banner.id, NOW)).toBe("invalid");
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ xpTotal: 900, xpLifetime: 1_200, xpBalance: 500 });
    expect(await db.xpEvent.count({ where: { userId } })).toBe(0);
    expect(await db.shopPurchase.count()).toBe(0);
    expect((await inv.getShopInventory(userId, communityId, NOW)).items).toMatchObject([{ itemId: "banner-aurora", source: "SHOP_PURCHASE" }]);
  });

  it("booster et carte de la semaine : « unsupported », aucune écriture", async () => {
    const booster = await db.shopOffer.create({ data: { weekKey: "2026-W52", kind: "BOOSTER", itemId: "tcg-booster", priceXp: PRICE, position: 1 } });
    const card = await db.shopOffer.create({ data: { weekKey: "2026-W52", kind: "WEEKLY_CARD", itemId: "carte-x", priceXp: PRICE, position: 2 } });
    expect(await svc.purchaseShopOffer(userId, communityId, booster.id, NOW)).toBe("unsupported");
    expect(await svc.purchaseShopOffer(userId, communityId, card.id, NOW)).toBe("unsupported");
    expect(await db.xpEvent.count()).toBe(0);
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ xpBalance: 500 });
  });

  it("interrupteur éteint : « disabled », aucune écriture", async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "");
    expect(await svc.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("disabled");
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ xpBalance: 500 });
    expect(await db.xpEvent.count()).toBe(0);
    expect(await db.shopPurchase.count()).toBe(0);
    expect(await inv.getShopInventory(userId, communityId, NOW)).toEqual({ enabled: false, items: [] });
  });

  it("verrou de ligne tenu par une autre session au-delà de 8 s : « busy », rien d'écrit, puis l'achat passe une fois le verrou levé", async () => {
    const { PrismaClient } = await import("@prisma/client");
    const holder = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
    let release!: () => void;
    const gate = new Promise<void>((done) => { release = done; });
    let held!: () => void;
    const acquired = new Promise<void>((done) => { held = done; });
    const external = holder.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;
      held();
      await gate;
    }, { timeout: 60_000 });
    await acquired;
    let outcome: unknown;
    const started = Date.now();
    try {
      outcome = await svc.purchaseShopOffer(userId, communityId, offerId, NOW);
    } finally {
      release();
      await external;
      await holder.$disconnect();
    }
    expect(outcome).toBe("busy");
    expect(Date.now() - started).toBeGreaterThanOrEqual(7_500);
    expect(Date.now() - started).toBeLessThan(15_000);
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ xpTotal: 900, xpLifetime: 1_200, xpBalance: 500 });
    expect(await db.xpEvent.count()).toBe(0);
    expect(await db.shopPurchase.count()).toBe(0);
    expect(await db.communityMemberCosmetic.count()).toBe(0);
    expect(await svc.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("purchased");
  }, 60_000);

  it("inventaire : achat de rotation, achat permanent, droit gagné et exclusif booster, une source par article, isolé par communauté", async () => {
    await svc.purchaseShopOffer(userId, communityId, offerId, NOW);
    await db.communityMemberCosmetic.create({ data: { communityId, userId, itemId: "frame-nebula" } });
    await db.profileEntitlement.create({ data: { communityId, userId, key: "name-gold", source: "EARNED", startsAt: new Date("2026-01-01T00:00:00Z") } });
    await db.profileEntitlement.create({ data: { communityId, userId, key: "booster-support", source: "BOOSTER", startsAt: new Date("2026-01-01T00:00:00Z") } });
    const result = await inv.getShopInventory(userId, communityId, NOW);
    expect(result.enabled).toBe(true);
    const bySource = Object.fromEntries(result.items.map((item) => [item.itemId, item]));
    expect(bySource["title-strategist"]).toMatchObject({ source: "ROTATION_PURCHASE", kind: "COSMETIC" });
    expect(bySource["frame-nebula"]).toMatchObject({ source: "SHOP_PURCHASE", kind: "COSMETIC" });
    expect(bySource["name-gold"]).toMatchObject({ source: "EARNED" });
    expect(bySource["name-nitro"]).toMatchObject({ source: "BOOSTER", acquiredAt: null });
    expect(result.items.filter((item) => item.itemId === "title-strategist")).toHaveLength(1);
    expect((await inv.getShopInventory(userId, otherCommunityId, NOW)).items).toEqual([]);
  });
});
