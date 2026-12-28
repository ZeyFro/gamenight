import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getShopWeek } from "@/lib/shop/rotation-week";
import { BOOSTER_XP_PRICE } from "@/lib/tcg/booster-rules";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
vi.mock("@/lib/notifications", () => ({ createNotification: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[tcg-no-cards] Postgres local absent : intégrations SKIPPÉES.");

const NOW = new Date("2026-12-22T10:00:00Z");
const DAY = "2026-12-22";
const WEEK = "2026-W52";
const BALANCE = 5_000;
const SOON = /Les cartes arrivent bientôt/;

describe.skipIf(!TEST_DATABASE_URL)("cartes allumées sans aucune carte tirable (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let boosters: typeof import("./booster-service");
  let shop: typeof import("@/lib/shop/purchase-service");
  let shopReads: typeof import("@/lib/shop/screen-reads");
  let screens: typeof import("./screen-reads");
  let missions: typeof import("@/lib/missions/mission-service");
  let communityId: string;
  let userId: string;
  let offerId: string;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    boosters = await import("./booster-service");
    shop = await import("@/lib/shop/purchase-service");
    shopReads = await import("@/lib/shop/screen-reads");
    screens = await import("./screen-reads");
    missions = await import("@/lib/missions/mission-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    for (const name of ["TCG_ENABLED", "MISSIONS_ENABLED", "SHOP_ROTATION_ENABLED"]) vi.stubEnv(name, "true");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    await db.$executeRawUnsafe('TRUNCATE "Card", "ShopOffer", "Membership", "Community", "User" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "no-cards", discordName: "Joueur" } })).id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
    await db.communityMemberStats.create({ data: { communityId, userId, xpTotal: BALANCE, xpBalance: BALANCE, xpLifetime: BALANCE } });
    expect(getShopWeek(NOW).weekKey).toBe(WEEK);
    offerId = (await db.shopOffer.create({ data: { weekKey: WEEK, kind: "BOOSTER", itemId: "tcg-booster", priceXp: BOOSTER_XP_PRICE, position: 0 } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 30_000);

  const makeCard = (data: { active?: boolean; metadata?: object; setCode?: string } = {}) =>
    db.card.create({ data: { code: `nc-${++serial}`, name: `Carte ${serial}`, rarity: "COMMON", ...data } });
  const member = () => ({ userId, communityId });
  const written = async () => ({
    balance: (await db.communityMemberStats.findFirstOrThrow()).xpBalance, events: await db.xpEvent.count(), ledger: await db.boosterLedger.count(),
    stock: (await db.boosterBalance.findFirst())?.count ?? 0, purchases: await db.shopPurchase.count(),
  });
  const NOTHING = { balance: BALANCE, events: 0, ledger: 0, stock: 0, purchases: 0 };
  const mission = (scope: "DAILY" | "WEEKLY", slot: number, missionType: string, status: "ACTIVE" | "COMPLETED" = "ACTIVE") =>
    db.missionAssignment.create({ data: { communityId, userId, scope, periodKey: scope === "DAILY" ? DAY : WEEK, slot, missionType, target: 1, progress: status === "ACTIVE" ? 0 : 1, status } });
  const current = async () => {
    const result = await missions.getCurrentMissions(userId, communityId, NOW, { tcgUsable: true });
    if (!result.ok) throw new Error(result.error);
    return result;
  };

  it("achat permanent refusé sans rien débiter, même en rafale ; possible dès qu'une carte est tirable", async () => {
    await makeCard({ active: false });
    await makeCard({ metadata: { exclusive: true } });
    const results = await Promise.all([1, 2, 3].map(() => boosters.purchaseBooster(userId, communityId, NOW)));
    for (const result of results) expect(result).toEqual({ ok: false, error: expect.stringMatching(SOON) });
    expect(await written()).toEqual(NOTHING);
    await makeCard();
    expect(await boosters.purchaseBooster(userId, communityId, NOW)).toMatchObject({ ok: true, boosters: 1 });
  });

  it("boutique de la semaine : booster refusé sans rien débiter, même en rafale ; possible dès qu'une carte est tirable", async () => {
    await makeCard({ metadata: { exclusive: true } });
    expect(await Promise.all([1, 2].map(() => shop.purchaseShopOffer(userId, communityId, offerId, NOW)))).toEqual(["no_cards", "no_cards"]);
    expect(await written()).toEqual(NOTHING);
    await makeCard();
    expect(await shop.purchaseShopOffer(userId, communityId, offerId, NOW)).toBe("purchased");
  });

  it("écrans : achat bloqué avec la même phrase, boosters gratuits conservés, retour à la normale", async () => {
    expect(await boosters.grantDailyPlayBooster(userId, communityId, "SESSION_PLAYED", NOW)).toBe(true);
    const offer = async () => (await shopReads.readWeeklyShop(member(), NOW)).current.offers[0];
    const room = await screens.readBoosterScreen(member(), NOW);
    expect(room).toMatchObject({ boosters: 1, cardsAvailable: false, buyBlocker: { code: "no_cards", message: expect.stringMatching(SOON) }, openBlocker: { code: "no_cards", message: expect.stringMatching(SOON) } });
    expect(await offer()).toMatchObject({ kind: "BOOSTER", buyBlocker: { code: "no_cards", message: expect.stringMatching(SOON) } });
    expect(await boosters.openBooster(userId, communityId)).toEqual({ ok: false, error: expect.stringMatching(SOON) });
    expect((await written()).stock).toBe(1);
    await makeCard();
    expect(await screens.readBoosterScreen(member(), NOW)).toMatchObject({ boosters: 1, cardsAvailable: true, buyBlocker: null, openBlocker: null });
    expect((await offer()).buyBlocker).toBeNull();
    expect(await boosters.openBooster(userId, communityId)).toMatchObject({ ok: true, boostersLeft: 0 });
  });

  it("la même règle que le tirage, y compris pour des métadonnées bizarres", async () => {
    const { hasDrawableCard, listDrawableCards } = await import("./drawable-cards");
    for (const metadata of [{}, { exclusive: true }, { exclusive: false }, { exclusive: "true" }, { exclusive: 1 }, { exclusive: null }, [], ["exclusive"]]) {
      await db.card.deleteMany();
      await makeCard({ metadata });
      expect(await hasDrawableCard(db), JSON.stringify(metadata)).toBe((await listDrawableCards(db)).length > 0);
    }
    await db.card.deleteMany();
    await makeCard({ active: false });
    expect(await hasDrawableCard(db)).toBe(false);
  });

  it("album : une exclusive possédée n'invite pas à ouvrir un booster, et la réponse est propre à chaque jeu", async () => {
    const album = async (key: string) => (await screens.readAlbumGame(member(), key)).cardsAvailable;
    const owned = await makeCard({ metadata: { exclusive: true }, setCode: "jeu-a" });
    await db.cardInventory.create({ data: { communityId, userId, cardId: owned.id, quantity: 1 } });
    expect((await screens.readAlbumGames(member())).cardsAvailable).toBe(false);
    expect(await album("jeu-a")).toBe(false);
    await makeCard({ setCode: "jeu-b" });
    expect((await screens.readAlbumGames(member())).cardsAvailable).toBe(true);
    expect([await album("jeu-a"), await album("jeu-b")]).toEqual([false, true]);
  });

  it("recyclage : la cible tirée ne dépasse jamais les doublons, même au tirage le plus haut", async () => {
    const card = await makeCard({ active: false });
    await db.cardInventory.create({ data: { communityId, userId, cardId: card.id, quantity: 8 } }); // 7 doublons
    expect((await missions.ensureMissionsForUser(userId, communityId, NOW, { tcgUsable: true, rng: () => 0.999999 })).ok).toBe(true);
    const targets = await db.missionAssignment.findMany({ where: { missionType: "CARD_RECYCLED" }, orderBy: { scope: "asc" }, select: { scope: true, target: true } });
    expect(targets).toEqual([{ scope: "DAILY", target: 6 }, { scope: "WEEKLY", target: 6 }]);
  });

  it("« Ouvrir un booster » n'est jamais tirée, puis redevient tirable", async () => {
    const drawn = async () => {
      await db.missionAssignment.deleteMany();
      expect((await missions.ensureMissionsForUser(userId, communityId, NOW, { tcgUsable: true })).ok).toBe(true);
      return (await db.missionAssignment.findMany()).map((row) => `${row.scope}:${row.missionType}`);
    };
    // Sans Steam, sans doublon, wishlist ni jeu possédé : tous les types proposables sont tirés, le résultat ne dépend pas du hasard.
    expect((await drawn()).sort()).toEqual(["DAILY:AVAILABILITY_SET", "DAILY:WISHLIST_PROPOSED", "WEEKLY:SESSION_VALIDATED", "WEEKLY:WISHLIST_PROPOSED"]);
    await makeCard();
    expect(await drawn()).toEqual(expect.arrayContaining(["DAILY:BOOSTER_OPENED", "WEEKLY:BOOSTER_OPENED"]));
  });

  it("déjà tirée : mise de côté sans être effacée, elle ne bloque plus les coffres et revient avec les cartes", async () => {
    await mission("DAILY", 0, "WISHLIST_VOTED", "COMPLETED");
    await mission("DAILY", 1, "BOOSTER_OPENED");
    await mission("WEEKLY", 0, "SESSION_VALIDATED", "COMPLETED");
    await mission("WEEKLY", 1, "BOOSTER_OPENED");
    const aside = await current();
    expect([...aside.daily, ...aside.weekly].map((row) => row.missionType)).toEqual(["WISHLIST_VOTED", "SESSION_VALIDATED"]);
    expect(aside.dailyChest.state).toBe("CLAIMABLE");
    expect(await missions.getMissionSummary(userId, communityId, NOW)).toMatchObject({ done: 1, total: 1, next: null, chestReady: true });
    expect(await missions.claimDailyChest(userId, communityId, NOW, { tcgUsable: true })).toEqual({ ok: true, boosters: 1 });
    expect(await missions.claimWeeklyChest(userId, communityId, NOW, { tcgUsable: true })).toEqual({ ok: true, boosters: 2, credited: 1 });
    expect(await db.missionAssignment.count()).toBe(4);

    await makeCard();
    const back = await current();
    expect(back.daily.map((row) => row.missionType)).toEqual(["WISHLIST_VOTED", "BOOSTER_OPENED"]);
    expect(back.dailyChest.state).toBe("CLAIMED");
    expect(await missions.claimDailyChest(userId, communityId, NOW, { tcgUsable: true })).toMatchObject({ ok: false });
  });

  it("déjà tirée et seule du jour : aucun coffre offert ; déjà terminée : elle compte toujours", async () => {
    const row = await mission("DAILY", 0, "BOOSTER_OPENED");
    expect((await current()).dailyChest.state).toBe("LOCKED");
    expect(await missions.claimDailyChest(userId, communityId, NOW, { tcgUsable: true })).toMatchObject({ ok: false });
    await db.missionAssignment.update({ where: { id: row.id }, data: { status: "COMPLETED", progress: 1 } });
    expect(await current()).toMatchObject({ daily: [{ missionType: "BOOSTER_OPENED" }], dailyChest: { state: "CLAIMABLE" } });
  });
});
