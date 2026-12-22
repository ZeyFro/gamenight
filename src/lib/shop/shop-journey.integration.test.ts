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

if (!TEST_DATABASE_URL) console.warn("[shop-journey] Postgres local absent : intégrations SKIPPÉES.");

// Catalogue et prix FICTIFS : propres à ce test.
const NOW = new Date("2026-12-22T10:00:00Z"); // 2026-W52, aperçu 2026-W53
const PRICE = 120;

describe.skipIf(!TEST_DATABASE_URL)("boutique tournante : parcours lecture, achat, équipement (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let rotation: typeof import("./rotation-service");
  let purchase: typeof import("./purchase-service");
  let equip: typeof import("./equip-service");
  let communityId: string;
  let userId: string;
  const key = () => ({ communityId_userId: { communityId, userId } });

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    rotation = await import("./rotation-service");
    purchase = await import("./purchase-service");
    equip = await import("./equip-service");
  });
  afterAll(async () => { await db?.$disconnect(); });

  beforeEach(async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    process.env.COMMUNITY_ISOLATION_ENABLED = "true";
    await db.$executeRawUnsafe(`TRUNCATE "ShopPurchase", "ShopOffer", "ProfileCustomization", "ProfileEntitlement", "CommunityMemberCosmetic", "XpEvent", "CommunityMemberStats", "Membership", "User", "Community" CASCADE`);
    communityId = (await db.community.create({ data: { slug: "jr-c", name: "Jr C", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "jr-1", discordName: "Un" } })).id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
    await db.communityMemberStats.create({ data: { communityId, userId, xpTotal: 900, xpLifetime: 1_200, xpBalance: 500 } });
    (await import("../default-community")).resetDefaultCommunityIdCache();
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("sync, lecture (avec id), achat par cet id, équipement ; xpTotal et xpLifetime inchangés ; l'id de « next » donne not_current", async () => {
    expect(await rotation.syncRotationCatalogue([
      { weekKey: "2026-W52", kind: "COSMETIC", itemId: "name-aurora", priceXp: PRICE, position: 0 },
      { weekKey: "2026-W52", kind: "COSMETIC", itemId: "title-strategist", priceXp: PRICE, position: 1 },
      { weekKey: "2026-W53", kind: "COSMETIC", itemId: "card-midnight", priceXp: PRICE, position: 0 },
    ])).toEqual({ enabled: true, upserted: 3 });

    const shop = await rotation.getShopRotation(NOW);
    if (!shop.enabled) throw new Error("boutique éteinte");
    const [aurora, strategist] = shop.current.offers;
    const [preview] = shop.next.offers;
    for (const offer of [aurora, strategist, preview]) expect(offer.id).toEqual(expect.any(String));
    expect(aurora).toMatchObject({ itemId: "name-aurora", priceXp: PRICE });

    expect(await purchase.purchaseShopOffer(userId, communityId, preview.id, NOW)).toBe("not_current");
    expect(await db.shopPurchase.count()).toBe(0);

    expect(await purchase.purchaseShopOffer(userId, communityId, aurora.id, NOW)).toBe("purchased");
    expect(await purchase.purchaseShopOffer(userId, communityId, strategist.id, NOW)).toBe("purchased");
    expect(await equip.equipRotationCosmetic(userId, communityId, aurora.itemId, NOW)).toBe("equipped");
    expect(await equip.equipRotationCosmetic(userId, communityId, strategist.itemId, NOW)).toBe("equipped");
    expect(await equip.equipRotationCosmetic(userId, communityId, preview.itemId, NOW)).toBe("not_owned");

    expect((await equip.getEquippedCosmetics(userId, communityId)).equipped).toEqual([
      { kind: "NAME_STYLE", itemId: "name-aurora" },
      { kind: "TITLE", itemId: "title-strategist" },
    ]);
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ xpTotal: 900, xpLifetime: 1_200, xpBalance: 500 - 2 * PRICE });
  });
});
