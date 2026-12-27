import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn() }));
if (!TEST_DATABASE_URL) console.warn("[tour-cosmetiques] Postgres local absent : intégrations SKIPPÉES.");

const NEW = ["aura-derniere-marche", "card-vault", "entrance-lift", "fx-wind", "name-engraved"];

describe.skipIf(!TEST_DATABASE_URL)("cosmétiques de la Tour (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let tower: typeof import("./tower-cosmetics");
  let profile: typeof import("./profile-customization");
  let shop: typeof import("./xp-shop");
  let here: string;
  let other: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    tower = await import("./tower-cosmetics");
    profile = await import("./profile-customization");
    shop = await import("./xp-shop");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    for (const name of ["TOWER_COSMETICS_ENABLED", "PROFILE_CUSTOMIZATION_ENABLED", "TOWER_CHALLENGES_ENABLED", "COMMUNITY_ISOLATION_ENABLED"]) vi.stubEnv(name, "true");
    vi.stubEnv("SEASON_PASS_ENABLED", "");
    await db.$executeRawUnsafe('TRUNCATE "Community", "User" CASCADE');
    here = (await db.community.create({ data: { slug: "default", name: "Ici", status: "ACTIVE", towerChallengesEnabled: true } })).id;
    other = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE", towerChallengesEnabled: true } })).id;
    (await import("./default-community")).resetDefaultCommunityIdCache();
  }, 30_000);

  async function climber(name: string, floors: number, status: "ACTIVE" | "REMOVED" = "ACTIVE") {
    const { id } = await db.user.create({ data: { discordId: "tour-" + name, discordName: name } });
    await db.membership.createMany({ data: [{ communityId: here, userId: id, status }, { communityId: other, userId: id, status: "ACTIVE" }] });
    await db.towerChallengeProgress.create({ data: { communityId: here, userId: id, floorsClimbed: floors } });
    return id;
  }
  const keys = async (userId: string, communityId = here) => (await db.profileEntitlement.findMany({ where: { userId, communityId }, orderBy: { key: "asc" } })).map(({ key }) => key);
  const pieces = async (userId: string, communityId = here) => (await keys(userId, communityId)).filter((key) => NEW.includes(key));

  it("rattrape les étages déjà atteints, une fois malgré des passages simultanés, sur ce serveur seulement, sans rien annoncer", async () => {
    const [top, almost, gone] = [await climber("haut", 90), await climber("presque", 39), await climber("parti", 90, "REMOVED")];
    const runs = await Promise.all([1, 2, 3].map(() => tower.grantTowerCosmetics()));
    expect(await pieces(top)).toEqual(NEW);
    expect(runs.reduce((sum, { granted }) => sum + granted, 0)).toBe(await db.profileEntitlement.count());
    expect(await pieces(almost)).toEqual([]);
    expect(await keys(almost)).toContain("aura-lucioles");
    expect([await keys(gone), await keys(top, other)]).toEqual([[], []]);
    expect(await tower.grantTowerCosmetics()).toEqual({ granted: 0 });
    expect([await db.notificationEvent.count(), await db.notification.count(), await db.xpEvent.count()]).toEqual([0, 0, 0]);
  });

  it("étage 40 atteint ensuite : donné au passage suivant ; un droit révoqué par un administrateur n'est pas rendu", async () => {
    const userId = await climber("monte", 39);
    await tower.grantTowerCosmetics();
    await db.towerChallengeProgress.updateMany({ where: { userId }, data: { floorsClimbed: 40 } });
    expect(await tower.grantTowerCosmetics()).toEqual({ granted: 1 });
    await profile.revokeProfileEntitlement({ communityId: here, userId, key: "name-engraved", source: "EARNED" } as never);
    expect(await tower.grantTowerCosmetics()).toEqual({ granted: 0 });
    expect((await profile.getCustomizationState(userId, here)).owned.has("name-engraved")).toBe(false);
  });

  it("éteint : ni le cron ni l'ouverture de la personnalisation ne donnent les nouvelles pièces ; ce qui est acquis le reste", async () => {
    const userId = await climber("eteint", 90);
    vi.stubEnv("TOWER_COSMETICS_ENABLED", "");
    expect(await tower.grantTowerCosmetics()).toEqual({ granted: 0 });
    const before = (await profile.getCustomizationState(userId, here)).owned;
    expect([NEW.some((key) => before.has(key)), before.has("aura-lucioles")]).toEqual([false, true]);
    vi.stubEnv("TOWER_COSMETICS_ENABLED", "true");
    await profile.syncEarnedEntitlements(userId, here);
    expect(await pieces(userId)).toEqual(NEW);
    vi.stubEnv("TOWER_COSMETICS_ENABLED", "");
    expect(await profile.saveCustomization(userId, here, { nameStyleId: "name-engraved" })).toBe("saved");
  });

  it("achat et équipement forcés : refusés, même avec du solde ou une ligne d'achat", async () => {
    const userId = await climber("tricheur", 0);
    await db.communityMemberStats.create({ data: { communityId: here, userId, xpBalance: 9_999 } });
    for (const itemId of [...NEW, "aura-compagnon", "fx-confetti", "aura-comete"]) {
      expect(await shop.buyShopItem(userId, here, itemId), itemId).toBe("invalid");
      await db.communityMemberCosmetic.create({ data: { communityId: here, userId, itemId } });
    }
    expect(await profile.saveCustomization(userId, here, { nameStyleId: "name-engraved" })).toBe("not_owned");
    expect(await profile.saveCustomization(userId, here, { cardThemeId: "card-vault" })).toBe("not_owned");
    expect(await profile.saveCustomization(userId, here, { frameFxId: "aura-comete" })).toBe("not_owned");
    expect((await db.communityMemberStats.findFirstOrThrow({ where: { userId } })).xpBalance).toBe(9_999);
  });
});
