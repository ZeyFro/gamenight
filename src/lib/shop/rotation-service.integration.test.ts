import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[shop-rotation] Postgres local absent : intégrations SKIPPÉES.");

// Prix FICTIFS : propres à ce test.
const o = (weekKey: string, itemId: string, position: number, kind: "COSMETIC" | "BOOSTER" | "WEEKLY_CARD" = "COSMETIC", priceXp = 111) => ({ weekKey, kind, itemId, priceXp, position });

describe.skipIf(!TEST_DATABASE_URL)("boutique tournante : rotation (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./rotation-service");

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./rotation-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => { await db.$executeRawUnsafe('TRUNCATE "ShopOffer" CASCADE'); });
  afterEach(() => { vi.unstubAllEnvs(); });

  const week52 = new Date("2026-12-22T10:00:00Z"); // 2026-W52, aperçu 2026-W53

  it("flag éteint : résultat désactivé, aucune lecture ni écriture", async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "");
    const findMany = vi.spyOn(db.shopOffer, "findMany");
    const upsert = vi.spyOn(db.shopOffer, "upsert");
    expect(await svc.getShopRotation(week52)).toEqual({ enabled: false });
    expect(await svc.syncRotationCatalogue([o("2026-W52", "a", 0)])).toEqual({ enabled: false, upserted: 0 });
    expect(findMany).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
    expect(await db.shopOffer.count()).toBe(0);
    vi.stubEnv("SHOP_ROTATION_ENABLED", "TRUE");
    expect(await svc.getShopRotation(week52)).toEqual({ enabled: false });
    vi.stubEnv("SHOP_ROTATION_ENABLED", "1");
    expect(await svc.getShopRotation(week52)).toEqual({ enabled: false });
    findMany.mockRestore();
    upsert.mockRestore();
  });

  it("semaine courante et aperçu de la suivante, triés par position", async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    await svc.syncRotationCatalogue([
      o("2026-W52", "c", 2), o("2026-W52", "a", 0), o("2026-W52", "b", 1, "BOOSTER"),
      o("2026-W53", "n2", 1), o("2026-W53", "n1", 0),
      o("2026-W51", "old", 0),
    ]);
    const r = await svc.getShopRotation(week52);
    if (!r.enabled) throw new Error("attendu : allumé");
    expect(r.current.weekKey).toBe("2026-W52");
    expect(r.current.offers.map((x) => x.itemId)).toEqual(["a", "b", "c"]);
    expect(r.current.offers[1]).toMatchObject({ kind: "BOOSTER", priceXp: 111, weekKey: "2026-W52" });
    expect(r.current.endsAt.toISOString()).toBe("2026-12-27T23:00:00.000Z");
    expect(r.current.msRemaining).toBe(r.current.endsAt.getTime() - week52.getTime());
    expect(r.next.weekKey).toBe("2026-W53");
    expect(r.next.startsAt.toISOString()).toBe("2026-12-27T23:00:00.000Z");
    expect(r.next.offers.map((x) => x.itemId)).toEqual(["n1", "n2"]);
  });

  it("semaine sans offre : liste vide, pas d'erreur", async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    const r = await svc.getShopRotation(week52);
    if (!r.enabled) throw new Error("attendu : allumé");
    expect(r.current.offers).toEqual([]);
    expect(r.next.offers).toEqual([]);
  });

  it("frontière du lundi : une milliseconde avant minuit, l'ancienne semaine ; à minuit, la nouvelle devient courante", async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    await svc.syncRotationCatalogue([o("2026-W52", "w52", 0), o("2026-W53", "w53", 0)]);
    const monday = Date.parse("2026-12-27T23:00:00.000Z"); // lundi 28 décembre 00:00 Paris
    const before = await svc.getShopRotation(new Date(monday - 1));
    const at = await svc.getShopRotation(new Date(monday));
    if (!before.enabled || !at.enabled) throw new Error("attendu : allumé");
    expect(before.current.offers.map((x) => x.itemId)).toEqual(["w52"]);
    expect(before.current.msRemaining).toBe(1);
    expect(before.next.offers.map((x) => x.itemId)).toEqual(["w53"]);
    expect(at.current.offers.map((x) => x.itemId)).toEqual(["w53"]);
    expect(at.current.weekKey).toBe("2026-W53");
    expect(at.next.weekKey).toBe("2027-W01");
    expect(at.next.offers).toEqual([]);
  });

  it("sync idempotent : deux passages = mêmes lignes ; une valeur changée est mise à jour ; rien n'est supprimé", async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    const data = [o("2026-W52", "a", 0), o("2026-W52", "b", 1)];
    expect(await svc.syncRotationCatalogue(data)).toEqual({ enabled: true, upserted: 2 });
    const first = await db.shopOffer.findMany({ orderBy: { itemId: "asc" } });
    await svc.syncRotationCatalogue(data);
    const second = await db.shopOffer.findMany({ orderBy: { itemId: "asc" } });
    expect(second).toEqual(first);
    await svc.syncRotationCatalogue([o("2026-W52", "a", 5, "COSMETIC", 222)]);
    expect(await db.shopOffer.count()).toBe(2); // « b » n'est plus dans le fichier mais reste en base
    const a = await db.shopOffer.findUniqueOrThrow({ where: { weekKey_itemId: { weekKey: "2026-W52", itemId: "a" } } });
    expect(a).toMatchObject({ position: 5, priceXp: 222 });
    expect(a.id).toBe(first[0].id);
  });

  it("catalogue réel vide : la synchronisation n'écrit rien", async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    expect(await svc.syncRotationCatalogue()).toEqual({ enabled: true, upserted: 0 });
    expect(await db.shopOffer.count()).toBe(0);
  });

  it("l'unicité (semaine, article) est imposée par la base", async () => {
    await db.shopOffer.create({ data: o("2026-W52", "a", 0) });
    await expect(db.shopOffer.create({ data: o("2026-W52", "a", 1) })).rejects.toThrow();
  });
});
