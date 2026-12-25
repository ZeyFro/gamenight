import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { getShopWeek } from "@/lib/shop/rotation-week";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(url); } }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: (await mocks.auth()).id }) }));
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  if (TEST_DATABASE_URL && new URL(TEST_DATABASE_URL).hostname !== "127.0.0.1") throw new Error("Postgres local uniquement");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[boutique V6] Postgres local absent : intégrations SKIPPÉES.");

/** Les écritures que la boutique V6 déclenche, telles qu'elle les appelle. */
describe.skipIf(!TEST_DATABASE_URL)("boutique V6 : achats et choix (Postgres local)", () => {
  let db: PrismaClient;
  let permanent: typeof import("./actions");
  let rotation: typeof import("./rotation-actions");
  let customization: typeof import("../personnalisation/actions");
  let communityId: string;
  let userId: string;
  let badges: string[];
  let serial = 0;

  beforeAll(async () => {
    const { PrismaClient: Client } = await import("@prisma/client");
    db = new Client({ datasourceUrl: TEST_DATABASE_URL });
    permanent = await import("./actions");
    rotation = await import("./rotation-actions");
    customization = await import("../personnalisation/actions");
  });
  afterAll(async () => {
    await db?.$disconnect();
    await (await import("@/lib/prisma")).prisma.$disconnect?.();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "ShopOffer", "Badge", "Membership", "Community", "User" CASCADE');
    for (const name of ["NEW_DESIGN_ENABLED", "V6_ENABLED", "COMMUNITY_ISOLATION_ENABLED", "SHOP_ROTATION_ENABLED", "PROFILE_CUSTOMIZATION_ENABLED"]) vi.stubEnv(name, "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "");
    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "");
    vi.stubEnv("GRADE_SHELVES_ENABLED", "");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    const discordId = `v6-boutique-${++serial}`;
    userId = (await db.user.create({ data: { discordId, discordName: "Joueuse" } })).id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
    await db.communityMemberStats.create({ data: { communityId, userId, xpBalance: 1_000 } });
    mocks.auth.mockResolvedValue({ id: userId, user: { discordId, sessionCreatedAt: Date.now() } });
    badges = [];
    for (const name of ["b1", "b2", "b3"]) {
      const { id } = await db.badge.create({ data: { name, icon: "★", description: name, category: "PARTICIPATION", rarity: "COMMON", criteria: {}, modifiedById: userId } });
      await db.userBadge.create({ data: { communityId, userId, badgeId: id } });
      badges.push(id);
    }
  }, 30_000);
  afterEach(() => { vi.unstubAllEnvs(); });

  const form = (...entries: [string, string][]) => { const data = new FormData(); for (const [key, value] of entries) data.append(key, value); return data; };
  const status = (call: Promise<unknown>) => call.then(() => "muet", (error: Error) => error.message.replace("/profil/boutique?status=", ""));
  const save = (...entries: [string, string][]) => status(customization.saveCustomizationAction(form(...entries)));
  const stats = () => db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } });
  const choices = () => db.profileCustomization.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } });
  const own = (...ids: string[]) => db.communityMemberCosmetic.createMany({ data: ids.map((itemId) => ({ communityId, userId, itemId })) });
  const spent = () => db.xpEvent.count({ where: { userId, reason: "SHOP_BALANCE_PURCHASE" } });

  it("achat permanent envoyé deux fois à la fois : un seul débit, un seul objet", async () => {
    const buy = () => status(permanent.buyShopItemAction(form(["itemId", "name-lagoon"])));
    const results = await Promise.all([buy(), buy()]);
    expect(results.filter((result) => result === "purchased")).toHaveLength(1);
    expect((await stats()).xpBalance).toBe(600);
    expect(await spent()).toBe(1);
    expect(await buy()).toBe("owned");
    expect((await stats()).xpBalance).toBe(600);
    expect(await db.communityMemberCosmetic.count({ where: { userId } })).toBe(1);
  });

  it("offre de la semaine : appel doublé, solde insuffisant ou semaine passée, sans débit en trop", async () => {
    const { weekKey } = getShopWeek(new Date());
    const publish = (itemId: string, priceXp: number, key: string, position: number) => db.shopOffer.create({ data: { weekKey: key, kind: "COSMETIC", itemId, priceXp, position } });
    const prism = await publish("aura-prisme", 750, weekKey, 0);
    const petals = await publish("aura-petales", 550, weekKey, 1);
    const old = await publish("aura-aube", 100, "2020-W01", 0);
    const buy = (offerId: string) => rotation.buyShopOfferAction({ offerId, alreadyPurchased: 0 });
    const twice = await Promise.all([buy(prism.id), buy(prism.id)]);
    expect(twice.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await buy(petals.id)).toMatchObject({ ok: false });
    expect(await buy(old.id)).toMatchObject({ ok: false });
    expect((await stats()).xpBalance).toBe(250);
    expect((await db.communityMemberCosmetic.findMany({ where: { userId } })).map(({ itemId }) => itemId)).toEqual(["aura-prisme"]);
  });

  it("rayons par grade : achat forcé d'un rayon fermé refusé sans débit, objet déjà acheté toujours portable", async () => {
    vi.stubEnv("GRADE_SHELVES_ENABLED", "true");
    const { weekKey } = getShopWeek(new Date());
    const offer = await db.shopOffer.create({ data: { weekKey, kind: "COSMETIC", itemId: "aura-petales", priceXp: 550, position: 0 } });
    const buy = (itemId: string) => status(permanent.buyShopItemAction(form(["itemId", itemId])));
    const untouched = async () => {
      expect((await stats()).xpBalance).toBe(1_000);
      expect(await spent()).toBe(0);
    };
    // Bronze (niveau 1) : couleur (Argent), ancienne couleur, police (Platine) et aura de la semaine (Or) sont fermées.
    expect(await Promise.all([buy("name-lagoon"), buy("color-mint"), buy("font-comic")])).toEqual(["locked", "locked", "locked"]);
    expect(await rotation.buyShopOfferAction({ offerId: offer.id, alreadyPurchased: 0 })).toMatchObject({ ok: false, error: expect.stringContaining("grade") });
    await untouched();
    expect(await db.communityMemberCosmetic.count({ where: { userId } })).toBe(0);

    // Déjà acheté avant l'allumage : « possédé » (jamais « fermé »), et il se porte.
    await own("name-aurora");
    expect(await buy("name-aurora")).toBe("owned");
    expect(await save(["only", "nameStyleId"], ["nameStyleId", "name-aurora"])).toBe("saved");

    // Le niveau à vie du serveur ouvre le rayon (niveau 4 = 450 XP) ; les dépenses ne le referment pas.
    await db.communityMemberStats.update({ where: { communityId_userId: { communityId, userId } }, data: { xpLifetime: 450 } });
    expect(await buy("name-lagoon")).toBe("purchased");
    expect(await buy("font-comic")).toBe("locked");
    expect((await stats()).xpBalance).toBe(600);
  });

  it("rayons par grade éteints : un débutant achète comme avant", async () => {
    expect(await status(permanent.buyShopItemAction(form(["itemId", "font-comic"])))).toBe("purchased");
  });

  it.each(["allumée", "éteinte"])("porter puis retirer un objet garde tous les autres choix et la vitrine (rotation %s)", async (mode) => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", mode === "allumée" ? "true" : "");
    await own("name-lagoon", "aura-aube", "banner-aurora", "title-strategist", "color-mint");
    expect(await save(["only", "showcase"], ...badges.map((id): [string, string] => ["showcase", id]))).toBe("saved");
    // Exclusif booster choisi puis droit en pause (C089) : aucune autre écriture ne doit l'effacer.
    await db.profileCustomization.update({ where: { communityId_userId: { communityId, userId } }, data: { nameFontId: "font-pause" } });
    const wear = async (field: string, itemId: string, on = true) => {
      if (mode === "éteinte") return expect(await save(["only", field], [field, on ? itemId : ""])).toBe("saved");
      expect(await (on ? rotation.equipShopCosmeticAction : rotation.unequipShopCosmeticAction)({ itemId })).toEqual({ ok: true });
    };
    await wear("frameFxId", "aura-aube");
    await wear("nameStyleId", "name-lagoon");
    await wear("bannerFxId", "banner-aurora"); // retirée de la vente, toujours portable
    for (const [kind, itemId] of [["TITLE", "title-strategist"], ["COLOR", "color-mint"]]) {
      if (mode === "éteinte") expect(await status(permanent.equipShopItemAction(form(["kind", kind], ["itemId", itemId])))).toBe("equipped");
      else expect(await rotation.equipShopCosmeticAction({ itemId })).toEqual({ ok: true });
    }
    const kept = { nameFontId: "font-pause", frameFxId: "aura-aube", bannerFxId: "banner-aurora", showcaseBadgeIds: badges };
    expect(await choices()).toMatchObject({ ...kept, nameStyleId: "name-lagoon" });
    await wear("nameStyleId", "name-lagoon", false);
    expect(await choices()).toMatchObject({ ...kept, nameStyleId: null });
    expect(await stats()).toMatchObject({ equippedTitleId: "title-strategist", equippedColorId: "color-mint", xpBalance: 1_000 });
  });

  it("un objet non possédé ne se porte pas, et rien ne change", async () => {
    expect(await save(["only", "nameStyleId"], ["nameStyleId", "name-lagoon"])).toBe("not_owned");
    expect(await rotation.equipShopCosmeticAction({ itemId: "aura-aube" })).toMatchObject({ ok: false });
    expect(await db.profileCustomization.count({ where: { userId, OR: [{ nameStyleId: { not: null } }, { frameFxId: { not: null } }] } })).toBe(0);
  });
});
