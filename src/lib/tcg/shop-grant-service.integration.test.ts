import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardRarity, Prisma, PrismaClient } from "@prisma/client";
import type { AccountBlobOps } from "@/lib/account-deletion";
import { friendPairKey } from "@/lib/friends-rules";
import { BOOSTER_DAILY_PURCHASE_CAP, BOOSTER_XP_PRICE, RARITIES } from "@/lib/tcg/booster-rules";
import type { GrantBoosterResult, GrantCardResult } from "./shop-grant-service";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@vercel/blob", () => ({ del: vi.fn(), list: vi.fn(), head: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
const trackMissionProgress = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/missions/hooks", async (original) => ({ ...(await original<object>()), trackMissionProgress }));

if (!TEST_DATABASE_URL) console.warn("[tcg-shop-grant] Postgres local absent : intégrations SKIPPÉES.");

/** Ce que l'appelant doit faire de tout statut autre que « granted ». */
class PurchaseCancelled extends Error {
  constructor(readonly status: string) { super(status); }
}

describe.skipIf(!TEST_DATABASE_URL)("TCG : octrois de la boutique tournante (Postgres local)", () => {
  let db: PrismaClient;
  let grants: typeof import("./shop-grant-service");
  let boosterSvc: typeof import("./booster-service");
  let duplicateSvc: typeof import("./duplicate-service");
  let shop: typeof import("@/lib/xp-shop");
  let communityId: string;
  let userId: string;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    grants = await import("./shop-grant-service");
    boosterSvc = await import("./booster-service");
    duplicateSvc = await import("./duplicate-service");
    shop = await import("@/lib/xp-shop");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User", "AccountDeletionLog" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("TCG_ENABLED", "true");
    trackMissionProgress.mockClear();
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    userId = await makeMember();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const makeMember = async (status: "ACTIVE" | "REMOVED" | null = "ACTIVE") => {
    const user = await db.user.create({ data: { discordId: `grant-${++serial}`, discordName: `Joueur ${serial}` } });
    if (status) await db.membership.create({ data: { communityId, userId: user.id, status } });
    return user.id;
  };
  const makeCard = (rarity: CardRarity = "RARE", data: Partial<Prisma.CardUncheckedCreateInput> = {}) =>
    db.card.create({ data: { code: `card-${++serial}`, name: `Carte ${serial}`, rarity, ...data } });
  const giveXp = (balance: number, id = userId) => db.communityMemberStats.upsert({
    where: { communityId_userId: { communityId, userId: id } },
    create: { communityId, userId: id, xpTotal: balance, xpBalance: balance, xpLifetime: balance },
    update: { xpBalance: balance },
  });
  const xpBalance = async () => (await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } })).xpBalance;
  const boosters = async (id = userId, cid = communityId) => (await db.boosterBalance.findUnique({ where: { communityId_userId: { communityId: cid, userId: id } } }))?.count ?? 0;
  const copies = async (cardId: string, id = userId, cid = communityId) =>
    (await db.cardInventory.findUnique({ where: { communityId_userId_cardId: { communityId: cid, userId: id, cardId } } }))?.quantity ?? 0;
  const grantBooster = (sourceId: string, over: { userId?: string; communityId?: string } = {}) =>
    db.$transaction((tx) => grants.grantBoosterInTx(tx, { communityId, userId, sourceId, ...over }));
  const grantCard = (cardCode: string, sourceId: string, over: { userId?: string; communityId?: string } = {}) =>
    db.$transaction((tx) => grants.grantCardInTx(tx, { communityId, userId, cardCode, sourceId, ...over }));
  const expectNothingWritten = async () => {
    expect(await db.boosterLedger.count()).toBe(0);
    expect(await db.boosterBalance.count()).toBe(0);
    expect(await db.cardGrantLedger.count()).toBe(0);
    expect(await db.cardInventory.count()).toBe(0);
    expect(await db.xpEvent.count()).toBe(0);
  };
  /** Achat fictif, tel que la boutique devra l'écrire : verrous, débit, octroi, et une erreur si l'octroi n'a pas eu lieu. */
  const purchase = (sourceId: string, grant: (tx: Prisma.TransactionClient) => Promise<GrantBoosterResult | GrantCardResult>) => db.$transaction(async (tx) => {
    const { lockCommunityProgress } = await import("@/lib/member-stats");
    expect(await lockCommunityProgress(tx, communityId, userId)).toBe(true);
    await tx.$queryRaw`SELECT "userId" FROM "CommunityMemberStats" WHERE "communityId" = ${communityId} AND "userId" = ${userId} FOR UPDATE`;
    if ((await shop.spendXpBalance(tx, communityId, userId, 100, sourceId)) === null) throw new PurchaseCancelled("insufficient");
    const result = await grant(tx);
    if (result.status !== "granted") throw new PurchaseCancelled(result.status);
    return result;
  });

  describe("booster", () => {
    it("octroie 1 booster avec la source dédiée, puis un rejeu ne crédite rien", async () => {
      expect(await grantBooster("achat-1")).toEqual({ status: "granted", boosters: 1 });
      expect(await grantBooster("achat-1")).toEqual({ status: "already_granted" });
      expect(await boosters()).toBe(1);
      expect(await db.boosterLedger.findMany({ select: { source: true, sourceId: true } })).toEqual([{ source: "SHOP_ROTATION", sourceId: "achat-1" }]);
      expect(await grantBooster("achat-2")).toEqual({ status: "granted", boosters: 2 });
    });

    it("appels simultanés avec le même sourceId : un seul crédit", async () => {
      const results = await Promise.all(Array.from({ length: 5 }, () => grantBooster("achat-1")));
      expect(results.map((r) => r.status).sort()).toEqual(["already_granted", "already_granted", "already_granted", "already_granted", "granted"]);
      expect(await boosters()).toBe(1);
    });

    it("ne consomme pas le plafond d'achats du jour, et le plafond atteint n'empêche pas l'octroi", async () => {
      await giveXp(BOOSTER_XP_PRICE * (BOOSTER_DAILY_PURCHASE_CAP + 1));
      for (let i = 0; i <= BOOSTER_DAILY_PURCHASE_CAP; i += 1) await grantBooster(`avant-${i}`);
      expect((await boosterSvc.getBoosterState(userId, communityId)).purchasedToday).toBe(0);
      await makeCard(); // l'octroi ci-dessus n'en a pas besoin, l'achat payant si (no-cards.integration.test.ts)
      const now = new Date();
      for (let i = 0; i < BOOSTER_DAILY_PURCHASE_CAP; i += 1) expect(await boosterSvc.purchaseBooster(userId, communityId, now)).toMatchObject({ ok: true });
      expect(await boosterSvc.purchaseBooster(userId, communityId, now)).toMatchObject({ ok: false });
      expect(await grantBooster("apres")).toEqual({ status: "granted", boosters: BOOSTER_DAILY_PURCHASE_CAP * 2 + 2 });
    });
  });

  describe("carte précise", () => {
    it.each(RARITIES.map((rarity) => [rarity]))("donne une carte %s", async (rarity) => {
      const card = await makeCard(rarity);
      expect(await grantCard(card.code, "achat-1")).toEqual({ status: "granted", card: { cardId: card.id, code: card.code, name: card.name, rarity }, quantity: 1 });
      expect(await copies(card.id)).toBe(1);
    });

    it("rejeu sans second exemplaire ; un autre sourceId ajoute 1 à une carte déjà possédée", async () => {
      const card = await makeCard();
      await db.cardInventory.create({ data: { communityId, userId, cardId: card.id, quantity: 3 } });
      expect(await grantCard(card.code, "achat-1")).toMatchObject({ status: "granted", quantity: 4 });
      expect(await grantCard(card.code, "achat-1")).toEqual({ status: "already_granted" });
      expect(await copies(card.id)).toBe(4);
      expect(await grantCard(card.code, "achat-2")).toMatchObject({ status: "granted", quantity: 5 });
      expect(await db.cardGrantLedger.count()).toBe(2);
    });

    it("un rejeu reste un rejeu quand la carte a été désactivée depuis", async () => {
      const card = await makeCard();
      await grantCard(card.code, "achat-1");
      await db.card.update({ where: { id: card.id }, data: { active: false } });
      expect(await grantCard(card.code, "achat-1")).toEqual({ status: "already_granted" });
    });

    it("même sourceId avec une autre carte : conflit signalé, seconde carte non donnée", async () => {
      const [first, second] = [await makeCard(), await makeCard()];
      await grantCard(first.code, "achat-1");
      expect(await grantCard(second.code, "achat-1")).toEqual({ status: "source_conflict", grantedCode: first.code });
      expect(await copies(second.id)).toBe(0);
      expect(await db.cardGrantLedger.count()).toBe(1);
    });

    it("appels simultanés avec le même sourceId : un seul exemplaire", async () => {
      const card = await makeCard();
      const results = await Promise.all(Array.from({ length: 5 }, () => grantCard(card.code, "achat-1")));
      expect(results.filter((r) => r.status === "granted")).toHaveLength(1);
      expect(results.filter((r) => r.status === "already_granted")).toHaveLength(4);
      expect(await copies(card.id)).toBe(1);
    });

    it("refuse une carte inconnue, inactive ou exclusive, sans rien écrire", async () => {
      const inactive = await makeCard("RARE", { active: false });
      const exclusive = await makeCard("LEGENDARY", { metadata: { exclusive: true } });
      expect(await grantCard("inconnue", "a")).toEqual({ status: "card_unknown" });
      expect(await grantCard(inactive.code, "b")).toEqual({ status: "card_inactive" });
      expect(await grantCard(exclusive.code, "c")).toEqual({ status: "card_exclusive" });
      await expectNothingWritten();
    });
  });

  describe("refus communs, sans écriture", () => {
    it("TCG éteint", async () => {
      vi.stubEnv("TCG_ENABLED", "");
      const card = await makeCard();
      expect(await grantBooster("a")).toEqual({ status: "tcg_disabled" });
      expect(await grantCard(card.code, "a")).toEqual({ status: "tcg_disabled" });
      await expectNothingWritten();
      expect(await db.communityMemberStats.count()).toBe(0);
    });

    it("membre retiré, non-membre et communauté inactive", async () => {
      const card = await makeCard();
      for (const id of [await makeMember("REMOVED"), await makeMember(null)]) {
        expect(await grantBooster("a", { userId: id })).toEqual({ status: "not_active_member" });
        expect(await grantCard(card.code, "a", { userId: id })).toEqual({ status: "not_active_member" });
      }
      await db.community.update({ where: { id: communityId }, data: { status: "SUSPENDED" } });
      expect(await grantBooster("a")).toEqual({ status: "not_active_member" });
      await expectNothingWritten();
      expect(await db.communityMemberStats.count()).toBe(0);
    });

    it("sourceId vide ou trop long : erreur explicite", async () => {
      const card = await makeCard();
      await expect(grantBooster(" ")).rejects.toThrow("sourceId");
      await expect(grantCard(card.code, "x".repeat(121))).rejects.toThrow("sourceId");
      await expectNothingWritten();
    });
  });

  describe("transaction de l'appelant", () => {
    it("débit d'XP et octroi dans la même transaction", async () => {
      await giveXp(250);
      const card = await makeCard("SUMMIT");
      expect(await purchase("shop-offer:s:tcg-booster", (tx) => grants.grantBoosterInTx(tx, { communityId, userId, sourceId: "shop-offer:s:tcg-booster" }))).toMatchObject({ status: "granted" });
      expect(await purchase("shop-offer:s:carte", (tx) => grants.grantCardInTx(tx, { communityId, userId, cardCode: card.code, sourceId: "shop-offer:s:carte" }))).toMatchObject({ status: "granted" });
      expect(await xpBalance()).toBe(50);
      expect([await boosters(), await copies(card.id)]).toEqual([1, 1]);
      expect(trackMissionProgress).not.toHaveBeenCalled();
    });

    it("un refus transformé en erreur annule le débit", async () => {
      await giveXp(250);
      const card = await makeCard("RARE", { active: false });
      await expect(purchase("s", (tx) => grants.grantCardInTx(tx, { communityId, userId, cardCode: card.code, sourceId: "s" }))).rejects.toMatchObject({ status: "card_inactive" });
      expect(await xpBalance()).toBe(250);
      await expectNothingWritten();
    });

    it("l'appelant échoue après l'octroi : rien n'est écrit, et le même sourceId reste utilisable", async () => {
      const card = await makeCard();
      await expect(db.$transaction(async (tx) => {
        expect(await grants.grantBoosterInTx(tx, { communityId, userId, sourceId: "s" })).toMatchObject({ status: "granted" });
        expect(await grants.grantCardInTx(tx, { communityId, userId, cardCode: card.code, sourceId: "s" })).toMatchObject({ status: "granted" });
        throw new PurchaseCancelled("panne");
      })).rejects.toMatchObject({ status: "panne" });
      await expectNothingWritten();
      expect(await grantBooster("s")).toMatchObject({ status: "granted" });
    });

    it("aucun interblocage avec l'ouverture, le recyclage et l'échange lancés en même temps", async () => {
      const [mine, theirs] = [await makeCard("RARE"), await makeCard("RARE")];
      const friendId = await makeMember();
      await db.friendship.create({ data: { requesterId: userId, addresseeId: friendId, pairKey: friendPairKey(userId, friendId), status: "ACCEPTED", respondedAt: new Date() } });
      await db.cardInventory.createMany({ data: [
        { communityId, userId, cardId: mine.id, quantity: 20 }, { communityId, userId: friendId, cardId: theirs.id, quantity: 20 },
      ] });
      await giveXp(1000);
      await db.boosterBalance.create({ data: { communityId, userId, count: 3 } });
      const settled = await Promise.allSettled([1, 2, 3].flatMap((i) => [
        purchase(`b-${i}`, (tx) => grants.grantBoosterInTx(tx, { communityId, userId, sourceId: `b-${i}` })),
        purchase(`c-${i}`, (tx) => grants.grantCardInTx(tx, { communityId, userId, cardCode: mine.code, sourceId: `c-${i}` })),
        grantCard(theirs.code, `f-${i}`, { userId: friendId }),
        boosterSvc.openBooster(userId, communityId),
        duplicateSvc.recycleDuplicates(userId, communityId, mine.id, 1),
        i % 2
          ? duplicateSvc.executeCardTrade({ initiatorId: userId, partnerId: friendId, communityId, offeredCardId: mine.id, requestedCardId: theirs.id })
          : duplicateSvc.executeCardTrade({ initiatorId: friendId, partnerId: userId, communityId, offeredCardId: theirs.id, requestedCardId: mine.id }),
      ]));
      expect(settled.flatMap((s) => (s.status === "rejected" ? [String(s.reason)] : []))).toEqual([]);
      expect(settled.flatMap((s) => (s.status === "fulfilled" && "ok" in s.value && !s.value.ok ? [s.value.error] : []))).toEqual([]);
      expect(await xpBalance()).toBe(400);
      expect(await boosters()).toBe(3);
      expect(await db.cardGrantLedger.count()).toBe(6);
    }, 40_000);
  });

  it("les communautés sont isolées : même membre, même sourceId, deux octrois distincts", async () => {
    const other = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    await db.membership.create({ data: { communityId: other, userId, status: "ACTIVE" } });
    const card = await makeCard();
    for (const cid of [communityId, other]) {
      expect(await grantBooster("s", { communityId: cid })).toEqual({ status: "granted", boosters: 1 });
      expect(await grantCard(card.code, "s", { communityId: cid })).toMatchObject({ status: "granted", quantity: 1 });
    }
    expect([await boosters(userId, other), await copies(card.id, userId, other)]).toEqual([1, 1]);
  });

  it("le registre est exporté puis supprimé avec le compte, sans toucher celui d'un autre membre", async () => {
    const card = await makeCard();
    const otherId = await makeMember();
    await grantCard(card.code, "s");
    await grantCard(card.code, "s", { userId: otherId });
    const { buildAccountExport } = await import("@/lib/account-export");
    expect((await buildAccountExport(userId))!.donnees.CardGrantLedger).toEqual([expect.objectContaining({ userId, cardId: card.id, source: "SHOP_ROTATION", sourceId: "s" })]);
    const blobOps: AccountBlobOps = { listPublicUrls: vi.fn().mockResolvedValue([]), deletePublic: vi.fn(), deletePrivate: vi.fn() };
    const { deleteAccount } = await import("@/lib/account-deletion");
    expect((await deleteAccount(userId, { blobOps })).status).toBe("deleted");
    expect(await db.cardGrantLedger.findMany({ select: { userId: true } })).toEqual([{ userId: otherId }]);
  });
});
