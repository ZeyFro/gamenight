import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Prix FICTIFS : construits ici, jamais ceux d'un futur catalogue.
const WEEK_NOW = new Date("2026-12-22T10:00:00Z"); // 2026-W52
const { db, stats, offers, lockState } = vi.hoisted(() => {
  const stats = { xpTotal: 2_000, xpLifetime: 2_000, xpBalance: 1_000 };
  const offers = new Map<string, { id: string; weekKey: string; kind: string; itemId: string; priceXp: number; position: number }>();
  const lockState = { member: true, failWith: null as unknown };
  const db = {
    $transaction: vi.fn(), $queryRaw: vi.fn(), $executeRaw: vi.fn(),
    shopOffer: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => offers.get(where.id) ?? null) },
    shopPurchase: { findFirst: vi.fn(async () => null), create: vi.fn() },
    communityMemberStats: {
      createMany: vi.fn(), findUniqueOrThrow: vi.fn(async () => stats),
      update: vi.fn(async ({ data }: { data: Record<string, { decrement: number }> }) => {
        for (const key of ["xpTotal", "xpLifetime", "xpBalance"] as const) if (data[key]) stats[key] -= data[key].decrement;
        return stats;
      }),
    },
    communityMemberCosmetic: { findMany: vi.fn(async () => [] as { itemId: string }[]), createMany: vi.fn() },
    profileEntitlement: { findMany: vi.fn(async () => []) },
    xpEvent: { create: vi.fn() },
  };
  return { db, stats, offers, lockState };
});
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/member-stats", () => ({ lockCommunityProgress: vi.fn(async () => lockState.member) }));
vi.mock("@/lib/community-scoped-client", () => ({ scopedTransactionPrisma: vi.fn(() => db) }));

import { purchaseShopOffer, shopOfferSourceId } from "./purchase-service";

const offer = (id: string, over: Partial<(typeof offers extends Map<string, infer V> ? V : never)> = {}) => {
  offers.set(id, { id, weekKey: "2026-W52", kind: "COSMETIC", itemId: "title-strategist", priceXp: 123, position: 0, ...over });
};

describe("boutique tournante : achat (service, base simulée)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    Object.assign(stats, { xpTotal: 2_000, xpLifetime: 2_000, xpBalance: 1_000 });
    Object.assign(lockState, { member: true, failWith: null });
    offers.clear();
    db.$transaction.mockImplementation(async (callback) => {
      if (lockState.failWith) throw lockState.failWith;
      return callback(db);
    });
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("interrupteur éteint : « disabled » sans aucune transaction ni écriture", async () => {
    vi.stubEnv("SHOP_ROTATION_ENABLED", "");
    offer("o1");
    expect(await purchaseShopOffer("u", "c", "o1", WEEK_NOW)).toBe("disabled");
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(stats.xpBalance).toBe(1_000);
  });

  it("cosmétique de profil refusé quand la personnalisation est éteinte ; un article historique reste vendable", async () => {
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "");
    offer("profil", { itemId: "name-aurora" });
    offer("historique");
    expect(await purchaseShopOffer("u", "c", "profil", WEEK_NOW)).toBe("disabled");
    expect(db.communityMemberStats.createMany).not.toHaveBeenCalled();
    expect(db.xpEvent.create).not.toHaveBeenCalled();
    expect(await purchaseShopOffer("u", "c", "historique", WEEK_NOW)).toBe("purchased");
  });

  it("offre inconnue ou identifiant vide : « invalid »", async () => {
    expect(await purchaseShopOffer("u", "c", "absente", WEEK_NOW)).toBe("invalid");
    expect(await purchaseShopOffer("u", "c", "", WEEK_NOW)).toBe("invalid");
    expect(db.xpEvent.create).not.toHaveBeenCalled();
  });

  it("achète au prix lu dans l'offre : xpBalance seul baisse, ledger au sourceId stable, ligne d'achat et cosmétique créés", async () => {
    offer("o1", { priceXp: 123 });
    expect(await purchaseShopOffer("u", "c", "o1", WEEK_NOW)).toBe("purchased");
    expect(stats).toEqual({ xpTotal: 2_000, xpLifetime: 2_000, xpBalance: 877 });
    expect(db.xpEvent.create).toHaveBeenCalledWith({ data: { communityId: "c", userId: "u", reason: "SHOP_BALANCE_PURCHASE", sourceId: shopOfferSourceId("2026-W52", "title-strategist"), amount: -123 } });
    expect(shopOfferSourceId("2026-W52", "title-strategist")).toBe("shop-offer:2026-W52:title-strategist");
    expect(db.shopPurchase.create).toHaveBeenCalledWith({ data: expect.objectContaining({ weekKey: "2026-W52", offerId: "o1", kind: "COSMETIC", itemId: "title-strategist", priceXp: 123 }) });
    expect(db.communityMemberCosmetic.createMany).toHaveBeenCalledWith({ data: [{ communityId: "c", userId: "u", itemId: "title-strategist" }], skipDuplicates: true });
  });

  it("un autre prix en base donne un autre débit (le prix n'est jamais en dur)", async () => {
    offer("o1", { priceXp: 7 });
    expect(await purchaseShopOffer("u", "c", "o1", WEEK_NOW)).toBe("purchased");
    expect(stats.xpBalance).toBe(993);
  });

  it("solde insuffisant : aucune écriture", async () => {
    offer("o1", { priceXp: 5_000 });
    expect(await purchaseShopOffer("u", "c", "o1", WEEK_NOW)).toBe("insufficient");
    expect(stats).toEqual({ xpTotal: 2_000, xpLifetime: 2_000, xpBalance: 1_000 });
    expect(db.xpEvent.create).not.toHaveBeenCalled();
    expect(db.shopPurchase.create).not.toHaveBeenCalled();
    expect(db.communityMemberCosmetic.createMany).not.toHaveBeenCalled();
  });

  it("offre d'une autre semaine (aperçu ou passée) : « not_current » sans écriture", async () => {
    offer("next", { weekKey: "2026-W53" });
    offer("past", { weekKey: "2026-W51" });
    expect(await purchaseShopOffer("u", "c", "next", WEEK_NOW)).toBe("not_current");
    expect(await purchaseShopOffer("u", "c", "past", WEEK_NOW)).toBe("not_current");
    expect(db.xpEvent.create).not.toHaveBeenCalled();
  });

  it("la semaine courante suit l'heure de Paris : dimanche 23:30 Paris reste 2026-W52, lundi 00:30 Paris est 2026-W53", async () => {
    offer("w52", { weekKey: "2026-W52" });
    expect(await purchaseShopOffer("u", "c", "w52", new Date("2026-12-27T22:30:00Z"))).toBe("purchased");
    expect(await purchaseShopOffer("u", "c", "w52", new Date("2026-12-27T23:30:00Z"))).toBe("not_current");
  });

  it("booster et carte de la semaine : « unsupported » (écriture TCG hors périmètre), aucune écriture", async () => {
    offer("b", { kind: "BOOSTER", itemId: "tcg-booster" });
    offer("c1", { kind: "WEEKLY_CARD", itemId: "card-x" });
    expect(await purchaseShopOffer("u", "c", "b", WEEK_NOW)).toBe("unsupported");
    expect(await purchaseShopOffer("u", "c", "c1", WEEK_NOW)).toBe("unsupported");
    expect(db.xpEvent.create).not.toHaveBeenCalled();
  });

  it("cosmétique inconnu du catalogue : « invalid »", async () => {
    offer("o1", { itemId: "n-existe-pas" });
    expect(await purchaseShopOffer("u", "c", "o1", WEEK_NOW)).toBe("invalid");
  });

  it("déjà possédé (cosmétique déjà acheté) : « already_owned » sans débit", async () => {
    offer("o1");
    db.communityMemberCosmetic.findMany.mockResolvedValueOnce([{ itemId: "title-strategist" }]);
    expect(await purchaseShopOffer("u", "c", "o1", WEEK_NOW)).toBe("already_owned");
    expect(stats.xpBalance).toBe(1_000);
    expect(db.xpEvent.create).not.toHaveBeenCalled();
  });

  it("déjà possédé par droit actif (cosmétique de profil attribué) : « already_owned » sans débit", async () => {
    offer("o1", { itemId: "name-aurora" });
    db.profileEntitlement.findMany.mockResolvedValueOnce([{ key: "name-aurora", source: "GRANT", startsAt: new Date("2026-01-01"), expiresAt: null, revokedAt: null }] as never);
    expect(await purchaseShopOffer("u", "c", "o1", WEEK_NOW)).toBe("already_owned");
    expect(db.xpEvent.create).not.toHaveBeenCalled();
  });

  it("achat déjà enregistré pour cette semaine : « already_owned » sans débit", async () => {
    offer("o1");
    db.shopPurchase.findFirst.mockResolvedValueOnce({ id: "p" } as never);
    expect(await purchaseShopOffer("u", "c", "o1", WEEK_NOW)).toBe("already_owned");
    expect(db.xpEvent.create).not.toHaveBeenCalled();
  });

  it("membre non actif ou communauté inactive : « invalid » sans écriture", async () => {
    offer("o1");
    lockState.member = false;
    expect(await purchaseShopOffer("u", "c", "o1", WEEK_NOW)).toBe("invalid");
    expect(db.communityMemberStats.createMany).not.toHaveBeenCalled();
  });

  it("délai de verrou dépassé (55P03) : « busy »; toute autre erreur remonte", async () => {
    offer("o1");
    lockState.failWith = Object.assign(new Error("canceling statement due to lock timeout"), { code: "55P03" });
    expect(await purchaseShopOffer("u", "c", "o1", WEEK_NOW)).toBe("busy");
    lockState.failWith = new Error("boum");
    await expect(purchaseShopOffer("u", "c", "o1", WEEK_NOW)).rejects.toThrow("boum");
  });

  it("transaction : marge de 15 s et lock_timeout de 8 s posé avant tout verrou", async () => {
    offer("o1");
    await purchaseShopOffer("u", "c", "o1", WEEK_NOW);
    expect(db.$transaction.mock.calls[0][1]).toEqual({ timeout: 15_000, maxWait: 10_000 });
    expect(JSON.stringify(db.$executeRaw.mock.calls[0])).toContain("lock_timeout");
    expect(db.$executeRaw.mock.calls[0].slice(1)).toEqual(["8000"]);
  });
});
