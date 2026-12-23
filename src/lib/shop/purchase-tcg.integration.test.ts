import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createNotification: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} };
  if (new URL(TEST_DATABASE_URL).hostname !== "127.0.0.1") throw new Error("Postgres local uniquement");
  return { prisma: new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) };
});
// Vraies fonctions du TCG, espionnées : un test peut leur faire renvoyer un refus APRÈS avoir écrit.
vi.mock("@/lib/tcg/shop-grant-service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tcg/shop-grant-service")>();
  return { ...actual, grantBoosterInTx: vi.fn(actual.grantBoosterInTx), grantCardInTx: vi.fn(actual.grantCardInTx) };
});

if (!TEST_DATABASE_URL) console.warn("[shop-purchase-tcg] Postgres local absent : intégrations SKIPPÉES.");

const NOW = new Date("2026-12-22T10:00:00Z"); // 2026-W52
const NEXT_WEEK = new Date("2026-12-28T09:00:00Z"); // 2026-W53
const BALANCE = 5_000;

describe.skipIf(!TEST_DATABASE_URL)("boutique tournante : achat du booster et de la carte de la semaine (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./purchase-service");
  let grants: typeof import("@/lib/tcg/shop-grant-service");
  let boosterSvc: typeof import("@/lib/tcg/booster-service");
  let logger: (typeof import("@/lib/logger"))["logger"];
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  let cardId: string;
  let boosterOffer: string;
  let cardOffer: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./purchase-service");
    grants = await import("@/lib/tcg/shop-grant-service");
    boosterSvc = await import("@/lib/tcg/booster-service");
    logger = (await import("@/lib/logger")).logger;
  });
  afterAll(async () => { await db?.$disconnect(); });

  const offer = async (kind: "BOOSTER" | "WEEKLY_CARD", weekKey = "2026-W52") =>
    (await db.shopOffer.create({ data: { weekKey, kind, itemId: kind === "BOOSTER" ? "tcg-booster" : cardId, priceXp: kind === "BOOSTER" ? 150 : 1_500, position: kind === "BOOSTER" ? 5 : 6 } })).id;

  beforeEach(async () => {
    vi.clearAllMocks();
    for (const name of ["SHOP_ROTATION_ENABLED", "TCG_ENABLED", "COMMUNITY_ISOLATION_ENABLED"]) vi.stubEnv(name, "true");
    await db.$executeRawUnsafe(`TRUNCATE "Card", "ShopOffer", "Membership", "User", "Community" CASCADE`);
    communityId = (await db.community.create({ data: { slug: "shop-t", name: "Shop T", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "shop-t2", name: "Shop T2", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "shop-t-1", discordName: "Un" } })).id;
    for (const c of [communityId, otherCommunityId]) {
      await db.membership.create({ data: { communityId: c, userId, status: "ACTIVE" } });
      await db.communityMemberStats.create({ data: { communityId: c, userId, xpTotal: 900, xpLifetime: 1_200, xpBalance: BALANCE } });
    }
    cardId = (await db.card.create({ data: { code: "leg-a", name: "A", rarity: "LEGENDARY" } })).id;
    boosterOffer = await offer("BOOSTER");
    cardOffer = await offer("WEEKLY_CARD");
    (await import("../default-community")).resetDefaultCommunityIdCache();
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  const buy = (offerId: string, now = NOW, c = communityId, already = 0) => svc.purchaseShopOffer(userId, c, offerId, now, already);
  const BOOSTER_SOURCE = "shop-offer:2026-W52:tcg-booster";
  const stats = (c = communityId) => db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId: c, userId } }, select: { xpTotal: true, xpLifetime: true, xpBalance: true } });
  const boosters = async (c = communityId) => (await db.boosterBalance.findUnique({ where: { communityId_userId: { communityId: c, userId } } }))?.count ?? 0;
  const copies = async (c = communityId) => (await db.cardInventory.findUnique({ where: { communityId_userId_cardId: { communityId: c, userId, cardId } } }))?.quantity ?? 0;
  /** Photo complète de ce qu'un achat peut écrire. */
  const snapshot = async () => ({
    stats: await db.communityMemberStats.findMany({ orderBy: { communityId: "asc" }, select: { communityId: true, xpTotal: true, xpLifetime: true, xpBalance: true } }),
    events: await db.xpEvent.findMany(),
    purchases: await db.shopPurchase.findMany(),
    cosmetics: await db.communityMemberCosmetic.findMany(),
    boosterLedger: await db.boosterLedger.findMany(),
    boosterBalance: await db.boosterBalance.findMany(),
    cardLedger: await db.cardGrantLedger.findMany(),
    cards: await db.cardInventory.findMany(),
  });

  it("booster : solde débité, booster crédité avec sa source dédiée, achat enregistré, xpTotal et xpLifetime inchangés", async () => {
    expect(await buy(boosterOffer)).toBe("purchased");
    expect(await stats()).toEqual({ xpTotal: 900, xpLifetime: 1_200, xpBalance: BALANCE - 150 });
    expect(await boosters()).toBe(1);
    const sourceId = "shop-offer:2026-W52:tcg-booster";
    expect(await db.boosterLedger.findMany()).toMatchObject([{ communityId, userId, source: "SHOP_ROTATION", sourceId, dayKey: "2026-12-22" }]);
    expect(await db.xpEvent.findMany()).toMatchObject([{ reason: "SHOP_BALANCE_PURCHASE", sourceId, amount: -150 }]);
    expect(await db.shopPurchase.findMany()).toMatchObject([{ communityId, userId, weekKey: "2026-W52", offerId: boosterOffer, kind: "BOOSTER", itemId: "tcg-booster", priceXp: 150 }]);
    expect(await db.communityMemberCosmetic.count()).toBe(0);
    expect(await buy(boosterOffer)).toBe("already_owned");
    expect((await stats()).xpBalance).toBe(BALANCE - 150);
  });

  it("carte : la dernière carte d'un jeu donne la récompense d'album ; le booster acheté, non", async () => {
    vi.stubEnv("TCG_USAGES_ENABLED", "true");
    await db.card.update({ where: { id: cardId }, data: { setCode: "jeu-a" } });
    expect(await buy(boosterOffer)).toBe("purchased");
    expect(await db.profileEntitlement.count()).toBe(0);
    expect(await buy(cardOffer)).toBe("purchased");
    expect((await db.profileEntitlement.findMany({ orderBy: { key: "asc" } })).map((row) => [row.communityId, row.key, row.source])).toEqual([
      [communityId, "aura-poussiere-cosmique", "EARNED"], [communityId, "ptitle-album", "EARNED"], [communityId, "tcg-album:jeu-a", "EARNED"],
    ]);
  });

  it("carte : solde débité, exemplaire et registre écrits, achat enregistré, xpTotal et xpLifetime inchangés", async () => {
    expect(await buy(cardOffer)).toBe("purchased");
    expect(await stats()).toEqual({ xpTotal: 900, xpLifetime: 1_200, xpBalance: BALANCE - 1_500 });
    expect(await copies()).toBe(1);
    const sourceId = `shop-offer:2026-W52:${cardId}`;
    expect(await db.cardGrantLedger.findMany()).toMatchObject([{ communityId, userId, cardId, source: "SHOP_ROTATION", sourceId }]);
    expect(await db.xpEvent.findMany()).toMatchObject([{ reason: "SHOP_BALANCE_PURCHASE", sourceId, amount: -1_500 }]);
    expect(await db.shopPurchase.findMany()).toMatchObject([{ communityId, userId, weekKey: "2026-W52", offerId: cardOffer, kind: "WEEKLY_CARD", itemId: cardId, priceXp: 1_500 }]);
    expect(await db.communityMemberCosmetic.count()).toBe(0);
    expect(await buy(cardOffer)).toBe("already_owned");
    expect((await stats()).xpBalance).toBe(BALANCE - 1_500);
  });

  it("carte déjà possédée par une autre source : un exemplaire de plus", async () => {
    await db.cardInventory.create({ data: { communityId, userId, cardId, quantity: 2 } });
    expect(await buy(cardOffer)).toBe("purchased");
    expect(await copies()).toBe(3);
  });

  it.each(["BOOSTER", "WEEKLY_CARD"] as const)("trois achats simultanés (%s) : un seul débit, un seul octroi", async (kind) => {
    const id = kind === "BOOSTER" ? boosterOffer : cardOffer;
    const results = await Promise.all([buy(id), buy(id), buy(id)]);
    expect(results.sort()).toEqual(["already_owned", "already_owned", "purchased"]);
    expect((await stats()).xpBalance).toBe(BALANCE - (kind === "BOOSTER" ? 150 : 1_500));
    expect(kind === "BOOSTER" ? await boosters() : await copies()).toBe(1);
    expect(await db.xpEvent.count()).toBe(1);
    expect(await db.shopPurchase.count()).toBe(1);
  });

  it("booster : trois achats successifs, chacun à son identifiant ; le quatrième est « limit_reached » sans débit", async () => {
    for (const already of [0, 1, 2]) expect(await buy(boosterOffer, NOW, communityId, already), String(already)).toBe("purchased");
    const before = await snapshot();
    expect(await buy(boosterOffer, NOW, communityId, 3)).toBe("limit_reached");
    for (const stale of [0, 1, 2, 4, -1, Number.NaN]) expect(await buy(boosterOffer, NOW, communityId, stale), String(stale)).toBe("already_owned");
    expect(await snapshot()).toEqual(before);

    expect(await stats()).toEqual({ xpTotal: 900, xpLifetime: 1_200, xpBalance: BALANCE - 450 });
    expect(await boosters()).toBe(3);
    const sourceIds = [BOOSTER_SOURCE, `${BOOSTER_SOURCE}:2`, `${BOOSTER_SOURCE}:3`];
    expect(before.events.map((row) => row.sourceId).sort()).toEqual(sourceIds);
    expect(before.events.map((row) => row.amount)).toEqual([-150, -150, -150]);
    expect(before.boosterLedger.map((row) => row.sourceId).sort()).toEqual(sourceIds);
    expect(before.purchases).toMatchObject([{ kind: "BOOSTER", itemId: "tcg-booster", priceXp: 150, quantity: 3 }]);
  });

  it.each([0, 1, 2])("cinq requêtes identiques simultanées avec %i déjà acheté : un seul achat", async (already) => {
    for (let i = 0; i < already; i += 1) expect(await buy(boosterOffer, NOW, communityId, i)).toBe("purchased");
    const results = await Promise.all(Array.from({ length: 5 }, () => buy(boosterOffer, NOW, communityId, already)));
    expect(results.sort()).toEqual(["already_owned", "already_owned", "already_owned", "already_owned", "purchased"]);
    expect((await stats()).xpBalance).toBe(BALANCE - 150 * (already + 1));
    expect(await boosters()).toBe(already + 1);
    expect(await db.xpEvent.count()).toBe(already + 1);
    expect(await db.shopPurchase.findMany()).toMatchObject([{ quantity: already + 1 }]);
  });

  it("booster : octroi refusé au deuxième achat, tout est annulé, quantité comprise ; l'achat reste possible ensuite", async () => {
    const actual = await vi.importActual<typeof import("@/lib/tcg/shop-grant-service")>("@/lib/tcg/shop-grant-service");
    expect(await buy(boosterOffer)).toBe("purchased");
    const before = await snapshot();
    vi.mocked(grants.grantBoosterInTx).mockImplementationOnce(async (tx, input) => {
      expect(input.sourceId).toBe(`${BOOSTER_SOURCE}:2`);
      expect(await actual.grantBoosterInTx(tx, input)).toMatchObject({ status: "granted" });
      return { status: "not_active_member" };
    });
    expect(await buy(boosterOffer, NOW, communityId, 1)).toBe("invalid");
    expect(await snapshot()).toEqual(before);
    expect(before.purchases).toMatchObject([{ quantity: 1 }]);
    expect(await buy(boosterOffer, NOW, communityId, 1)).toBe("purchased");
    expect(await db.shopPurchase.findMany()).toMatchObject([{ quantity: 2 }]);
  });

  it("solde épuisé au deuxième booster : « insufficient », quantité inchangée", async () => {
    await db.communityMemberStats.updateMany({ data: { xpBalance: 299 } });
    expect(await buy(boosterOffer)).toBe("purchased");
    const before = await snapshot();
    expect(await buy(boosterOffer, NOW, communityId, 1)).toBe("insufficient");
    expect(await snapshot()).toEqual(before);
  });

  it("carte et cosmétique : 1 par semaine, même en annonçant le bon nombre", async () => {
    const cosmeticOffer = (await db.shopOffer.create({ data: { weekKey: "2026-W52", kind: "COSMETIC", itemId: "color-mint", priceXp: 200, position: 0 } })).id;
    for (const id of [cardOffer, cosmeticOffer]) expect(await buy(id)).toBe("purchased");
    const before = await snapshot();
    for (const id of [cardOffer, cosmeticOffer]) {
      expect(await buy(id, NOW, communityId, 1)).toBe("limit_reached");
      expect(await buy(id)).toBe("already_owned");
    }
    expect(await snapshot()).toEqual(before);
    expect(before.purchases.map((row) => row.quantity)).toEqual([1, 1]);
  });

  it("lecture de la semaine : quantité et limite par article, par membre et par communauté ; remise à zéro le lundi ; éteint = vide", async () => {
    const { getWeeklyPurchases } = await import("./weekly-purchases-service");
    const nextBooster = await offer("BOOSTER", "2026-W53");
    const read = async (now = NOW, c = communityId) => (await getWeeklyPurchases(userId, c, now)).items.map((item) => [item.offerId, item.kind, item.purchased, item.limit]);
    expect(await read()).toEqual([[boosterOffer, "BOOSTER", 0, 3], [cardOffer, "WEEKLY_CARD", 0, 1]]);
    for (const already of [0, 1]) await buy(boosterOffer, NOW, communityId, already);
    await buy(cardOffer);
    expect(await read()).toEqual([[boosterOffer, "BOOSTER", 2, 3], [cardOffer, "WEEKLY_CARD", 1, 1]]);
    expect(await read(NOW, otherCommunityId)).toEqual([[boosterOffer, "BOOSTER", 0, 3], [cardOffer, "WEEKLY_CARD", 0, 1]]);
    expect(await read(NEXT_WEEK)).toEqual([[nextBooster, "BOOSTER", 0, 3]]);
    vi.stubEnv("SHOP_ROTATION_ENABLED", "");
    expect(await getWeeklyPurchases(userId, communityId, NOW)).toEqual({ enabled: false, items: [] });
  });

  it("compte : l'export contient la quantité achetée, la suppression efface la ligne", async () => {
    for (const already of [0, 1, 2]) await buy(boosterOffer, NOW, communityId, already);
    const { buildAccountExport } = await import("@/lib/account-export");
    expect((await buildAccountExport(userId))!.donnees.ShopPurchase).toEqual([expect.objectContaining({ itemId: "tcg-booster", priceXp: 150, quantity: 3 })]);
    const { deleteAccount } = await import("@/lib/account-deletion");
    const blobOps = { listPublicUrls: vi.fn(async () => []), deletePublic: vi.fn(async () => {}), deletePrivate: vi.fn(async () => {}) };
    expect((await deleteAccount(userId, { blobOps })).status).toBe("deleted");
    expect(await db.shopPurchase.count({ where: { userId } })).toBe(0);
  });

  it("octroi refusé après le débit et ses propres écritures : tout est annulé", async () => {
    const actual = await vi.importActual<typeof import("@/lib/tcg/shop-grant-service")>("@/lib/tcg/shop-grant-service");
    const before = await snapshot();
    let debited: number | undefined;
    const readDebit = async (tx: Prisma.TransactionClient) => { debited = (await tx.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } })).xpBalance; };
    vi.mocked(grants.grantBoosterInTx).mockImplementationOnce(async (tx, input) => {
      await readDebit(tx);
      expect(await actual.grantBoosterInTx(tx, input)).toMatchObject({ status: "granted" });
      return { status: "not_active_member" };
    });
    expect(await buy(boosterOffer)).toBe("invalid");
    expect(debited).toBe(BALANCE - 150); // le refus arrive bien APRÈS le débit
    expect(await snapshot()).toEqual(before);

    vi.mocked(grants.grantCardInTx).mockImplementationOnce(async (tx, input) => {
      await readDebit(tx);
      expect(await actual.grantCardInTx(tx, input)).toMatchObject({ status: "granted" });
      return { status: "tcg_disabled" };
    });
    expect(await buy(cardOffer)).toBe("disabled");
    expect(debited).toBe(BALANCE - 1_500);
    expect(await snapshot()).toEqual(before);

    expect(await buy(boosterOffer)).toBe("purchased"); // rien ne reste bloqué
    expect(await buy(cardOffer)).toBe("purchased");
  });

  it("vrais refus du registre TCG (déjà octroyé, autre carte au même identifiant) : aucun débit, le conflit est journalisé", async () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => {});
    const otherCard = await db.card.create({ data: { code: "leg-b", name: "B", rarity: "LEGENDARY" } });
    await db.boosterLedger.create({ data: { communityId, userId, source: "SHOP_ROTATION", sourceId: "shop-offer:2026-W52:tcg-booster", dayKey: "2026-12-22" } });
    await db.cardGrantLedger.create({ data: { communityId, userId, cardId: otherCard.id, source: "SHOP_ROTATION", sourceId: `shop-offer:2026-W52:${cardId}` } });
    const before = await snapshot();
    expect(await buy(boosterOffer)).toBe("already_owned");
    expect(log).not.toHaveBeenCalled();
    expect(await buy(cardOffer)).toBe("invalid");
    expect(log).toHaveBeenCalledExactlyOnceWith("shop-purchase", expect.any(Error), { userId, communityId, offerId: cardOffer, grantedCode: "leg-b" });
    expect(await snapshot()).toEqual(before);
    log.mockRestore();
  });

  it("erreur inattendue pendant l'octroi : elle remonte et rien n'est écrit", async () => {
    const before = await snapshot();
    vi.mocked(grants.grantBoosterInTx).mockRejectedValueOnce(new Error("boum"));
    await expect(buy(boosterOffer)).rejects.toThrow("boum");
    expect(await snapshot()).toEqual(before);
  });

  it("solde insuffisant : aucune écriture", async () => {
    await db.communityMemberStats.updateMany({ data: { xpBalance: 149 } });
    const before = await snapshot();
    expect(await buy(boosterOffer)).toBe("insufficient");
    expect(await buy(cardOffer)).toBe("insufficient");
    expect(await snapshot()).toEqual(before);
  });

  it("TCG éteint : « disabled », aucune écriture", async () => {
    vi.stubEnv("TCG_ENABLED", "");
    const before = await snapshot();
    expect(await buy(boosterOffer)).toBe("disabled");
    expect(await buy(cardOffer)).toBe("disabled");
    expect(await snapshot()).toEqual(before);
  });

  it.each<[string, Prisma.CardUpdateInput]>([
    ["inactive", { active: false }],
    ["exclusive", { metadata: { exclusive: true } }],
    ["Mythique", { rarity: "MYTHIC" }],
    ["Sommet", { rarity: "SUMMIT" }],
    ["Épique", { rarity: "EPIC" }],
  ])("carte publiée puis devenue %s : « invalid » sans débit", async (_label, data) => {
    await db.card.update({ where: { id: cardId }, data });
    const before = await snapshot();
    expect(await buy(cardOffer)).toBe("invalid");
    expect(await snapshot()).toEqual(before);
  });

  it("carte en train de passer Mythique pendant l'achat : l'achat attend la modification, puis refuse", async () => {
    const before = await snapshot();
    let pending!: Promise<string>;
    await db.$transaction(async (tx) => {
      await tx.card.update({ where: { id: cardId }, data: { rarity: "MYTHIC" } });
      pending = buy(cardOffer);
      await new Promise((done) => setTimeout(done, 500));
    }, { timeout: 15_000 });
    expect(await pending).toBe("invalid");
    expect(await snapshot()).toEqual(before);
  });

  it("les 3 boosters de la rotation et les 3 achats quotidiens du booster permanent sont indépendants, dans les deux sens", async () => {
    for (const already of [0, 1, 2]) expect(await buy(boosterOffer, NOW, communityId, already)).toBe("purchased");
    for (let i = 0; i < 3; i += 1) expect(await boosterSvc.purchaseBooster(userId, communityId, NOW)).toMatchObject({ ok: true });
    expect(await boosterSvc.purchaseBooster(userId, communityId, NOW)).toMatchObject({ ok: false });
    expect(await boosters()).toBe(6);

    for (let i = 0; i < 3; i += 1) expect(await boosterSvc.purchaseBooster(userId, otherCommunityId, NOW)).toMatchObject({ ok: true });
    for (const already of [0, 1, 2]) expect(await buy(boosterOffer, NOW, otherCommunityId, already)).toBe("purchased");
    expect(await boosters(otherCommunityId)).toBe(6);
  });

  it("rachat possible la semaine suivante, pour le booster et la même carte", async () => {
    const nextBooster = await offer("BOOSTER", "2026-W53");
    const nextCard = await offer("WEEKLY_CARD", "2026-W53");
    expect(await buy(nextCard)).toBe("not_current");
    for (const id of [boosterOffer, cardOffer]) expect(await buy(id)).toBe("purchased");
    for (const id of [nextBooster, nextCard]) expect(await buy(id, NEXT_WEEK)).toBe("purchased");
    expect(await buy(cardOffer, NEXT_WEEK)).toBe("not_current");
    expect([await boosters(), await copies()]).toEqual([2, 2]);
    expect((await stats()).xpBalance).toBe(BALANCE - 2 * 1_650);
  });

  it("limite atteinte : 3 nouveaux boosters la semaine suivante", async () => {
    const nextBooster = await offer("BOOSTER", "2026-W53");
    for (const already of [0, 1, 2]) expect(await buy(boosterOffer, NOW, communityId, already)).toBe("purchased");
    expect(await buy(boosterOffer, NOW, communityId, 3)).toBe("limit_reached");
    for (const already of [0, 1, 2]) expect(await buy(nextBooster, NEXT_WEEK, communityId, already)).toBe("purchased");
    expect(await buy(nextBooster, NEXT_WEEK, communityId, 3)).toBe("limit_reached");
    expect(await boosters()).toBe(6);
    expect((await db.shopPurchase.findMany({ orderBy: { weekKey: "asc" } })).map((row) => [row.weekKey, row.quantity])).toEqual([["2026-W52", 3], ["2026-W53", 3]]);
  });

  it("communautés isolées : l'achat de l'une ne touche pas l'autre, qui peut acheter à son tour", async () => {
    for (const id of [boosterOffer, cardOffer]) expect(await buy(id)).toBe("purchased");
    expect(await stats(otherCommunityId)).toEqual({ xpTotal: 900, xpLifetime: 1_200, xpBalance: BALANCE });
    expect([await boosters(otherCommunityId), await copies(otherCommunityId)]).toEqual([0, 0]);
    for (const id of [boosterOffer, cardOffer]) expect(await buy(id, NOW, otherCommunityId)).toBe("purchased");
    expect([await boosters(), await copies(), await boosters(otherCommunityId), await copies(otherCommunityId)]).toEqual([1, 1, 1, 1]);
  });
});
