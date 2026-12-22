import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShopOfferInput } from "./rotation-rules";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[shop-rotation] Postgres local absent : intégrations SKIPPÉES.");

const WEEK52 = new Date("2026-12-22T10:00:00Z"); // 2026-W52, aperçu 2026-W53
const MONDAY = new Date("2026-12-27T23:00:00.000Z"); // lundi 28 décembre 00:00 Paris, 2026-W53
const manual = (weekKey: string, itemId: string, position: number, kind: ShopOfferInput["kind"] = "COSMETIC"): ShopOfferInput => ({ weekKey, kind, itemId, position });

describe.skipIf(!TEST_DATABASE_URL)("boutique tournante : publication et aperçu (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./rotation-service");
  let logger: (typeof import("@/lib/logger"))["logger"];

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./rotation-service");
    logger = (await import("@/lib/logger")).logger;
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "ShopOffer", "Card" CASCADE');
    for (const name of ["SHOP_ROTATION_ENABLED", "TCG_ENABLED", "PROFILE_CUSTOMIZATION_ENABLED"]) vi.stubEnv(name, "true");
    await db.card.createMany({
      data: [
        { code: "leg-a", name: "A", rarity: "LEGENDARY" },
        { code: "leg-b", name: "B", rarity: "LEGENDARY" },
        { code: "leg-off", name: "Off", rarity: "LEGENDARY", active: false },
        { code: "leg-exclu", name: "Exclu", rarity: "LEGENDARY", metadata: { exclusive: true } },
        { code: "epic", name: "Epic", rarity: "EPIC" },
      ],
    });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  const rows = (weekKey?: string) => db.shopOffer.findMany({ where: { weekKey }, orderBy: [{ weekKey: "asc" }, { position: "asc" }] });
  const read = async (now: Date, catalogue?: readonly ShopOfferInput[]) => {
    const shop = await svc.getShopRotation(now, catalogue);
    if (!shop.enabled) throw new Error("attendu : allumé");
    return shop;
  };
  const withoutId = (offers: readonly object[]) => offers.map((offer) => ({ ...offer, id: undefined }));

  it("interrupteur éteint : zéro lecture, zéro écriture", async () => {
    const spies = [vi.spyOn(db.shopOffer, "findMany"), vi.spyOn(db.card, "findMany"), vi.spyOn(db, "$transaction")];
    for (const value of ["", "TRUE", "1"]) {
      vi.stubEnv("SHOP_ROTATION_ENABLED", value);
      expect(await svc.getShopRotation(WEEK52)).toEqual({ enabled: false });
    }
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    expect(await db.shopOffer.count()).toBe(0);
  });

  it("première lecture : publie 5 cosmétiques, 1 booster et 1 carte Légendaire ; la lecture suivante rend les mêmes lignes", async () => {
    const shop = await read(WEEK52);
    expect(shop.current).toMatchObject({ weekKey: "2026-W52", msRemaining: MONDAY.getTime() - WEEK52.getTime() });
    expect(shop.current.endsAt).toEqual(MONDAY);
    expect(shop.current.offers.map((offer) => offer.kind)).toEqual([...Array(5).fill("COSMETIC"), "BOOSTER", "WEEKLY_CARD"]);
    const stored = await rows();
    expect(stored.map((row) => row.id)).toEqual(shop.current.offers.map((offer) => offer.id));
    expect(stored[5]).toMatchObject({ itemId: "tcg-booster", priceXp: 150 });
    const card = await db.card.findUniqueOrThrow({ where: { id: stored[6].itemId } });
    expect(["leg-a", "leg-b"]).toContain(card.code);
    expect(stored[6].priceXp).toBe(1_500);
    expect(await read(WEEK52)).toEqual(shop);
    expect(await rows()).toEqual(stored);
  });

  it("aucune Légendaire disponible : pas de carte cette semaine", async () => {
    await db.card.updateMany({ data: { active: false } });
    expect((await read(WEEK52)).current.offers.map((offer) => offer.kind)).toEqual([...Array(5).fill("COSMETIC"), "BOOSTER"]);
  });

  it("lectures simultanées : une seule publication, mêmes identifiants pour tous", async () => {
    const shops = await Promise.all(Array.from({ length: 8 }, () => read(WEEK52)));
    expect(await db.shopOffer.count()).toBe(7);
    const expected = (await rows()).map((row) => row.id);
    for (const shop of shops) expect(shop.current.offers.map((offer) => offer.id)).toEqual(expected);
  });

  it("semaine publiée figée : ni le catalogue manuel, ni les cartes ne la changent", async () => {
    const before = await read(WEEK52);
    const stored = await rows();
    await db.card.create({ data: { code: "leg-c", name: "C", rarity: "LEGENDARY" } });
    const after = await read(WEEK52, [manual("2026-W52", "color-mint", 0)]);
    expect(after.current.offers).toEqual(before.current.offers);
    expect(await rows()).toEqual(stored);
  });

  it("une semaine qui a une seule ligne est publiée : jamais complétée", async () => {
    await db.shopOffer.create({ data: { weekKey: "2026-W52", kind: "COSMETIC", itemId: "color-mint", priceXp: 1, position: 0 } });
    expect((await read(WEEK52)).current.offers).toMatchObject([{ itemId: "color-mint", priceXp: 1 }]);
    expect(await db.shopOffer.count()).toBe(1);
  });

  it("aperçu : jamais écrit, sans identifiant, sans reprise, et égal à la publication du lundi", async () => {
    const before = await read(new Date(MONDAY.getTime() - 1));
    expect(before.current.weekKey).toBe("2026-W52");
    expect(before.next.weekKey).toBe("2026-W53");
    expect(before.next.startsAt).toEqual(MONDAY);
    expect(before.next.offers).toHaveLength(7);
    for (const offer of before.next.offers) expect(offer).not.toHaveProperty("id");
    expect(await rows("2026-W53")).toEqual([]);
    const current = new Set(before.current.offers.filter((offer) => offer.kind !== "BOOSTER").map((offer) => offer.itemId));
    expect(before.next.offers.filter((offer) => current.has(offer.itemId))).toEqual([]);

    const monday = await read(MONDAY);
    expect(monday.current.weekKey).toBe("2026-W53");
    expect(withoutId(monday.current.offers)).toEqual(withoutId(before.next.offers));
    expect(monday.next.weekKey).toBe("2027-W01");
  });

  it("aperçu identique à la publication même si des interrupteurs masquaient la semaine courante", async () => {
    vi.stubEnv("TCG_ENABLED", "");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "");
    const before = await read(WEEK52);
    const monday = await read(MONDAY);
    expect(withoutId(monday.current.offers)).toEqual(withoutId(before.next.offers));
    expect(await rows("2026-W53")).toHaveLength(7); // tout est publié, le masquage n'agit qu'à la lecture
  });

  it("semaine précédente jamais publiée : on évite sa saisie manuelle, sinon son tirage", async () => {
    const { planShopWeek } = await import("./rotation-plan");
    // W52 sans exclusion : on ne remonte pas à W51.
    const drawn = planShopWeek({ weekKey: "2026-W52", catalogue: [], cards: await db.card.findMany(), previousItemIds: new Set() }).offers.map((offer) => offer.itemId);
    const monday = (await read(MONDAY)).current.offers.filter((offer) => offer.kind !== "BOOSTER");
    expect(monday.filter((offer) => drawn.includes(offer.itemId))).toEqual([]);
    expect(await rows("2026-W52")).toEqual([]);

    await db.$executeRawUnsafe('TRUNCATE "ShopOffer" CASCADE');
    const avoided = monday[0].itemId;
    const other = await read(MONDAY, [manual("2026-W52", avoided, 0)]);
    expect(other.current.offers.map((offer) => offer.itemId)).not.toContain(avoided);
  });

  it("semaine manuelle prioritaire : seule sa saisie est publiée, aux prix du code, sans complément", async () => {
    const catalogue = [manual("2026-W52", "name-aurora", 1), manual("2026-W52", "leg-b", 0, "WEEKLY_CARD"), manual("2026-W53", "color-mint", 0)];
    const legB = await db.card.findUniqueOrThrow({ where: { code: "leg-b" } });
    const shop = await read(WEEK52, catalogue);
    expect(shop.current.offers).toMatchObject([
      { kind: "WEEKLY_CARD", itemId: legB.id, priceXp: 1_500, position: 0 },
      { kind: "COSMETIC", itemId: "name-aurora", priceXp: 450, position: 1 },
    ]);
    expect(shop.next.offers).toEqual([{ weekKey: "2026-W53", kind: "COSMETIC", itemId: "color-mint", priceXp: 200, position: 0 }]);
  });

  it("carte manuelle non éligible : non publiée, journalisée, sans remplacement", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const shop = await read(WEEK52, [manual("2026-W52", "color-mint", 0), manual("2026-W52", "leg-exclu", 1, "WEEKLY_CARD")]);
    expect(shop.current.offers.map((offer) => offer.itemId)).toEqual(["color-mint"]);
    expect(await db.shopOffer.count()).toBe(1);
    expect(warn).toHaveBeenCalledExactlyOnceWith("shop-rotation", expect.any(String), { weekKey: "2026-W52", itemIds: ["leg-exclu"] });
  });

  it("masquage à la lecture selon les interrupteurs, pour la semaine et l'aperçu, sans toucher aux lignes", async () => {
    const full = await read(WEEK52);
    const stored = await rows();
    const { getProfileCosmetic } = await import("@/lib/profile-cosmetics");
    const catalogue = [manual("2026-W53", "color-mint", 0), manual("2026-W53", "name-aurora", 1), manual("2026-W53", "tcg-booster", 2, "BOOSTER"), manual("2026-W53", "leg-a", 3, "WEEKLY_CARD")];
    const nextKinds = async () => (await read(WEEK52, catalogue)).next.offers.map((offer) => offer.itemId);

    vi.stubEnv("TCG_ENABLED", "");
    expect((await read(WEEK52)).current.offers).toEqual(full.current.offers.filter((offer) => offer.kind === "COSMETIC"));
    expect(await nextKinds()).toEqual(["color-mint", "name-aurora"]);

    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "");
    expect((await read(WEEK52)).current.offers).toEqual(full.current.offers.filter((offer) => !getProfileCosmetic(offer.itemId)));
    expect(await nextKinds()).toEqual(["color-mint", "tcg-booster", expect.any(String)]);

    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    expect(await read(WEEK52)).toEqual(full);
    expect(await rows()).toEqual(stored);
  });

  it("carte devenue inactive, exclusive ou d'une autre rareté : masquée, sans remplacement, et de retour si elle est rétablie", async () => {
    const full = (await read(WEEK52)).current.offers;
    const cardId = full[6].itemId;
    for (const data of [{ active: false }, { metadata: { exclusive: true } }, { rarity: "MYTHIC" as const }, { rarity: "EPIC" as const }]) {
      await db.card.update({ where: { id: cardId }, data });
      expect((await read(WEEK52)).current.offers).toEqual(full.slice(0, 6));
      await db.card.update({ where: { id: cardId }, data: { active: true, metadata: {}, rarity: "LEGENDARY" } });
    }
    expect((await read(WEEK52)).current.offers).toEqual(full);
  });

  it("bannière d'une semaine déjà publiée : masquée à la lecture, ligne conservée", async () => {
    await db.shopOffer.createMany({ data: ["banner-aurora", "color-mint"].map((itemId, position) => ({ weekKey: "2026-W52", kind: "COSMETIC", itemId, priceXp: 600, position })) });
    expect((await read(WEEK52)).current.offers.map((offer) => offer.itemId)).toEqual(["color-mint"]);
    expect(await rows("2026-W52")).toHaveLength(2);
  });

  it("l'unicité (semaine, article) est imposée par la base", async () => {
    const data = { weekKey: "2026-W52", kind: "COSMETIC", itemId: "a", priceXp: 1, position: 0 };
    await db.shopOffer.create({ data });
    await expect(db.shopOffer.create({ data: { ...data, position: 1 } })).rejects.toThrow();
  });
});
