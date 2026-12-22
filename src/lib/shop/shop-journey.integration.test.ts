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

const NOW = new Date("2026-12-22T10:00:00Z"); // 2026-W52, aperçu 2026-W53
const BALANCE = 1_000;

describe.skipIf(!TEST_DATABASE_URL)("boutique tournante : parcours lecture, achat, équipement (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let rotation: typeof import("./rotation-service");
  let purchase: typeof import("./purchase-service");
  let equip: typeof import("./equip-service");
  let inventory: typeof import("./inventory-service");
  let getPurchasableItem: (typeof import("@/lib/xp-shop"))["getPurchasableItem"];
  let communityId: string;
  let userId: string;
  const key = () => ({ communityId_userId: { communityId, userId } });

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    rotation = await import("./rotation-service");
    purchase = await import("./purchase-service");
    equip = await import("./equip-service");
    inventory = await import("./inventory-service");
    ({ getPurchasableItem } = await import("@/lib/xp-shop"));
  });
  afterAll(async () => { await db?.$disconnect(); });

  beforeEach(async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    process.env.COMMUNITY_ISOLATION_ENABLED = "true";
    await db.$executeRawUnsafe(`TRUNCATE "Card", "ShopPurchase", "ShopOffer", "ProfileCustomization", "ProfileEntitlement", "CommunityMemberCosmetic", "XpEvent", "CommunityMemberStats", "Membership", "User", "Community" CASCADE`);
    communityId = (await db.community.create({ data: { slug: "jr-c", name: "Jr C", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "jr-1", discordName: "Un" } })).id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
    await db.communityMemberStats.create({ data: { communityId, userId, xpTotal: 900, xpLifetime: 1_200, xpBalance: BALANCE } });
    (await import("../default-community")).resetDefaultCommunityIdCache();
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("lecture (avec id), achat par cet id, équipement ; xpTotal et xpLifetime inchangés ; l'id d'une autre semaine donne not_current", async () => {
    const shop = await rotation.getShopRotation(NOW, [
      { weekKey: "2026-W52", kind: "COSMETIC", itemId: "name-aurora", position: 0 },
      { weekKey: "2026-W52", kind: "COSMETIC", itemId: "title-strategist", position: 1 },
    ]);
    if (!shop.enabled) throw new Error("boutique éteinte");
    const [aurora, strategist] = shop.current.offers;
    expect(aurora).toMatchObject({ id: expect.any(String), itemId: "name-aurora", priceXp: 450 });
    expect(strategist).toMatchObject({ id: expect.any(String), itemId: "title-strategist", priceXp: 250 });

    // L'aperçu n'a pas d'identifiant : on insère à la main l'offre d'une autre semaine.
    const other = await db.shopOffer.create({ data: { weekKey: "2026-W53", kind: "COSMETIC", itemId: "card-midnight", priceXp: 400, position: 0 } });
    expect(await purchase.purchaseShopOffer(userId, communityId, other.id, NOW)).toBe("not_current");
    expect(await db.shopPurchase.count()).toBe(0);

    expect(await purchase.purchaseShopOffer(userId, communityId, aurora.id, NOW)).toBe("purchased");
    expect(await purchase.purchaseShopOffer(userId, communityId, strategist.id, NOW)).toBe("purchased");
    expect(await equip.equipRotationCosmetic(userId, communityId, aurora.itemId, NOW)).toBe("equipped");
    expect(await equip.equipRotationCosmetic(userId, communityId, strategist.itemId, NOW)).toBe("equipped");
    expect(await equip.equipRotationCosmetic(userId, communityId, other.itemId, NOW)).toBe("not_owned");

    expect((await equip.getEquippedCosmetics(userId, communityId)).equipped).toEqual([
      { kind: "NAME_STYLE", itemId: "name-aurora" },
      { kind: "TITLE", itemId: "title-strategist" },
    ]);
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ xpTotal: 900, xpLifetime: 1_200, xpBalance: BALANCE - 700 });
  });

  it("achat d'un cosmétique publié automatiquement, au prix de la boutique permanente", async () => {
    const shop = await rotation.getShopRotation(NOW);
    if (!shop.enabled) throw new Error("boutique éteinte");
    const [offer] = shop.current.offers;
    expect(offer.kind).toBe("COSMETIC");
    expect(offer.priceXp).toBe(getPurchasableItem(offer.itemId)?.price);
    expect(await purchase.purchaseShopOffer(userId, communityId, offer.id, NOW)).toBe("purchased");
    expect(await db.shopPurchase.findMany()).toMatchObject([{ weekKey: "2026-W52", itemId: offer.itemId, priceXp: offer.priceXp }]);
    expect((await db.communityMemberStats.findUniqueOrThrow({ where: key() })).xpBalance).toBe(BALANCE - offer.priceXp);
  });

  it("semaine automatique : achat des trois types ; seul le cosmétique est dans l'inventaire et s'équipe", async () => {
    await db.card.create({ data: { code: "leg", name: "Leg", rarity: "LEGENDARY" } });
    await db.communityMemberStats.update({ where: key(), data: { xpBalance: 5_000 } });
    const shop = await rotation.getShopRotation(NOW);
    if (!shop.enabled) throw new Error("boutique éteinte");
    const [cosmetic, booster, card] = (["COSMETIC", "BOOSTER", "WEEKLY_CARD"] as const).map((kind) => shop.current.offers.find((offer) => offer.kind === kind)!);
    expect([booster.priceXp, card.priceXp]).toEqual([150, 1_500]);
    for (const offer of [cosmetic, booster, card]) expect(await purchase.purchaseShopOffer(userId, communityId, offer.id, NOW)).toBe("purchased");

    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ xpTotal: 900, xpLifetime: 1_200, xpBalance: 5_000 - 1_650 - cosmetic.priceXp });
    expect(await db.boosterBalance.findMany()).toMatchObject([{ communityId, userId, count: 1 }]);
    expect(await db.cardInventory.findMany()).toMatchObject([{ communityId, userId, cardId: card.itemId, quantity: 1 }]);
    expect(await db.shopPurchase.count()).toBe(3);
    expect(await db.communityMemberCosmetic.findMany()).toMatchObject([{ itemId: cosmetic.itemId }]);

    expect((await inventory.getShopInventory(userId, communityId, NOW)).items).toMatchObject([{ itemId: cosmetic.itemId, source: "ROTATION_PURCHASE", kind: "COSMETIC" }]);
    expect(await equip.equipRotationCosmetic(userId, communityId, cosmetic.itemId, NOW)).toBe("equipped");
    expect(await equip.equipRotationCosmetic(userId, communityId, booster.itemId, NOW)).toBe("invalid");
    expect(await equip.equipRotationCosmetic(userId, communityId, card.itemId, NOW)).toBe("invalid");
  });
});
