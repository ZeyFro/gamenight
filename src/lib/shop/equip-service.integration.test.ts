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

if (!TEST_DATABASE_URL) console.warn("[shop-equip] Postgres local absent : intégrations SKIPPÉES.");

const NOW = new Date("2026-12-22T10:00:00Z"); // 2026-W52
const SHOWCASE = ["b1", "b2", "b3"];

describe.skipIf(!TEST_DATABASE_URL)("boutique tournante : équipement (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./equip-service");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  const key = (c = communityId, u = userId) => ({ communityId_userId: { communityId: c, userId: u } });

  /** Possession par achat de rotation : même lignes que `purchaseShopOffer` (cosmétique + achat de la semaine donnée). */
  async function ownByRotation(itemId: string, weekKey: string, c = communityId) {
    const offer = await db.shopOffer.upsert({ where: { weekKey_itemId: { weekKey, itemId } }, create: { weekKey, kind: "COSMETIC", itemId, priceXp: 100, position: 0 }, update: {} });
    await db.communityMemberCosmetic.create({ data: { communityId: c, userId, itemId } });
    await db.shopPurchase.create({ data: { communityId: c, userId, weekKey, offerId: offer.id, kind: "COSMETIC", itemId, priceXp: 100 } });
  }

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./equip-service");
  });
  afterAll(async () => { await db?.$disconnect(); });

  beforeEach(async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    process.env.COMMUNITY_ISOLATION_ENABLED = "true";
    await db.$executeRawUnsafe(`TRUNCATE "ShopPurchase", "ShopOffer", "ProfileCustomization", "ProfileEntitlement", "CommunityMemberCosmetic", "XpEvent", "CommunityMemberStats", "Membership", "User", "Community" CASCADE`);
    communityId = (await db.community.create({ data: { slug: "eq-c", name: "Eq C", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "eq-c2", name: "Eq C2", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "eq-1", discordName: "Un" } })).id;
    for (const c of [communityId, otherCommunityId]) {
      await db.membership.create({ data: { communityId: c, userId, status: "ACTIVE" } });
      await db.communityMemberStats.create({ data: { communityId: c, userId, xpTotal: 900, xpLifetime: 1_200, xpBalance: 500 } });
    }
    (await import("../default-community")).resetDefaultCommunityIdCache();
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("bannière retirée de la vente : son acheteur l'équipe et la retire ; qui ne la possède pas est refusé", async () => {
    expect(await svc.equipRotationCosmetic(userId, communityId, "banner-nebula", NOW)).toBe("not_owned");
    await db.communityMemberCosmetic.create({ data: { communityId, userId, itemId: "banner-nebula" } });
    expect(await svc.equipRotationCosmetic(userId, communityId, "banner-nebula", NOW)).toBe("equipped");
    expect((await db.profileCustomization.findUniqueOrThrow({ where: key() })).bannerFxId).toBe("banner-nebula");
    expect(await svc.unequipRotationCosmetic(userId, communityId, "BANNER_FX", NOW)).toBe("unequipped");
    expect((await db.profileCustomization.findUniqueOrThrow({ where: key() })).bannerFxId).toBeNull();
  });

  it("équipe un type de profil possédé : colonne du type écrite, vitrine et autres types inchangés, aucune écriture d'XP", async () => {
    await ownByRotation("name-aurora", "2026-W52");
    await db.profileCustomization.create({ data: { communityId, userId, cardThemeId: null, showcaseBadgeIds: SHOWCASE } });
    expect(await svc.equipRotationCosmetic(userId, communityId, "name-aurora", NOW)).toBe("equipped");
    expect(await db.profileCustomization.findUniqueOrThrow({ where: key() })).toMatchObject({ nameStyleId: "name-aurora", cardThemeId: null, effectId: null, showcaseBadgeIds: SHOWCASE });
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ xpTotal: 900, xpLifetime: 1_200, xpBalance: 500 });
    expect(await db.xpEvent.count()).toBe(0);
  });

  it("article non possédé : « not_owned », aucune ligne écrite", async () => {
    expect(await svc.equipRotationCosmetic(userId, communityId, "name-aurora", NOW)).toBe("not_owned");
    expect(await svc.equipRotationCosmetic(userId, communityId, "title-strategist", NOW)).toBe("not_owned");
    expect(await svc.equipRotationCosmetic(userId, communityId, "name-gold", NOW)).toBe("not_owned"); // gagné, non obtenu
    expect(await db.profileCustomization.count()).toBe(0);
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ equippedTitleId: null });
  });

  it("équiper remplace dans le même type et laisse les autres types", async () => {
    await ownByRotation("name-aurora", "2026-W52");
    await ownByRotation("name-sunset", "2026-W52");
    await ownByRotation("card-midnight", "2026-W52");
    await svc.equipRotationCosmetic(userId, communityId, "name-aurora", NOW);
    await svc.equipRotationCosmetic(userId, communityId, "card-midnight", NOW);
    expect(await svc.equipRotationCosmetic(userId, communityId, "name-sunset", NOW)).toBe("equipped");
    expect(await db.profileCustomization.findUniqueOrThrow({ where: key() })).toMatchObject({ nameStyleId: "name-sunset", cardThemeId: "card-midnight" });
    expect((await svc.getEquippedCosmetics(userId, communityId)).equipped).toEqual([
      { kind: "NAME_STYLE", itemId: "name-sunset" },
      { kind: "CARD_THEME", itemId: "card-midnight" },
    ]);
  });

  it("déséquiper ne retire que le type demandé (idempotent, vitrine intacte)", async () => {
    await ownByRotation("name-aurora", "2026-W52");
    await ownByRotation("card-midnight", "2026-W52");
    await db.profileCustomization.create({ data: { communityId, userId, showcaseBadgeIds: SHOWCASE } });
    await svc.equipRotationCosmetic(userId, communityId, "name-aurora", NOW);
    await svc.equipRotationCosmetic(userId, communityId, "card-midnight", NOW);
    expect(await svc.unequipRotationCosmetic(userId, communityId, "NAME_STYLE", NOW)).toBe("unequipped");
    expect(await svc.unequipRotationCosmetic(userId, communityId, "NAME_STYLE", NOW)).toBe("unequipped");
    expect(await db.profileCustomization.findUniqueOrThrow({ where: key() })).toMatchObject({ nameStyleId: null, cardThemeId: "card-midnight", showcaseBadgeIds: SHOWCASE });
    expect(await db.communityMemberCosmetic.count({ where: { userId, itemId: "name-aurora" } })).toBe(1); // la possession reste
  });

  it("article historique : délégué à equipShopItem (equipped*Id), remplace, se déséquipe", async () => {
    await ownByRotation("title-strategist", "2026-W52");
    await ownByRotation("title-night-owl", "2026-W52");
    await ownByRotation("color-mint", "2026-W52");
    expect(await svc.equipRotationCosmetic(userId, communityId, "title-strategist", NOW)).toBe("equipped");
    expect(await svc.equipRotationCosmetic(userId, communityId, "title-night-owl", NOW)).toBe("equipped");
    expect(await svc.equipRotationCosmetic(userId, communityId, "color-mint", NOW)).toBe("equipped");
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ equippedTitleId: "title-night-owl", equippedColorId: "color-mint", equippedFrameId: null, xpBalance: 500 });
    expect(await db.profileCustomization.count()).toBe(0);
    expect((await svc.getEquippedCosmetics(userId, communityId)).equipped).toEqual([{ kind: "TITLE", itemId: "title-night-owl" }, { kind: "COLOR", itemId: "color-mint" }]);
    expect(await svc.unequipRotationCosmetic(userId, communityId, "TITLE", NOW)).toBe("unequipped");
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key() })).toMatchObject({ equippedTitleId: null, equippedColorId: "color-mint" });
  });

  it("article acheté une semaine passée : toujours équipable, quelle que soit la semaine courante", async () => {
    await ownByRotation("fx-shine", "2026-W40");
    await ownByRotation("title-strategist", "2026-W40");
    expect(await svc.equipRotationCosmetic(userId, communityId, "fx-shine", NOW)).toBe("equipped");
    expect(await svc.equipRotationCosmetic(userId, communityId, "title-strategist", NOW)).toBe("equipped");
  });

  it("cosmétique gagné (droit actif) équipable ; exclusif booster refusé sans soutien actif", async () => {
    await db.profileEntitlement.create({ data: { communityId, userId, key: "name-gold", source: "EARNED", startsAt: NOW } });
    expect(await svc.equipRotationCosmetic(userId, communityId, "name-gold", NOW)).toBe("equipped");
    expect(await svc.equipRotationCosmetic(userId, communityId, "name-nitro", NOW)).toBe("not_owned");
  });

  it("isolation : possédé dans une communauté, refusé dans l'autre, rien écrit là-bas", async () => {
    await ownByRotation("name-aurora", "2026-W52");
    await ownByRotation("title-strategist", "2026-W52");
    expect(await svc.equipRotationCosmetic(userId, otherCommunityId, "name-aurora", NOW)).toBe("not_owned");
    expect(await svc.equipRotationCosmetic(userId, otherCommunityId, "title-strategist", NOW)).toBe("not_owned");
    expect(await db.profileCustomization.count({ where: { communityId: otherCommunityId } })).toBe(0);
    expect(await db.communityMemberStats.findUniqueOrThrow({ where: key(otherCommunityId) })).toMatchObject({ equippedTitleId: null });
    expect(await svc.equipRotationCosmetic(userId, communityId, "name-aurora", NOW)).toBe("equipped");
    expect((await svc.getEquippedCosmetics(userId, otherCommunityId)).equipped).toEqual([]);
  });

  it("interrupteur de la rotation éteint : « disabled », aucune écriture ni lecture", async () => {
    await ownByRotation("name-aurora", "2026-W52");
    vi.stubEnv("SHOP_ROTATION_ENABLED", "");
    expect(await svc.equipRotationCosmetic(userId, communityId, "name-aurora", NOW)).toBe("disabled");
    expect(await svc.unequipRotationCosmetic(userId, communityId, "NAME_STYLE", NOW)).toBe("disabled");
    expect(await svc.getEquippedCosmetics(userId, communityId)).toEqual({ enabled: false, equipped: [] });
    expect(await db.profileCustomization.count()).toBe(0);
  });

  it("personnalisation du profil éteinte : un type de profil est « disabled » sans écriture, l'historique reste équipable", async () => {
    await ownByRotation("name-aurora", "2026-W52");
    await ownByRotation("title-strategist", "2026-W52");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "");
    expect(await svc.equipRotationCosmetic(userId, communityId, "name-aurora", NOW)).toBe("disabled");
    expect(await db.profileCustomization.count()).toBe(0);
    expect(await svc.equipRotationCosmetic(userId, communityId, "title-strategist", NOW)).toBe("equipped");
  });
});
