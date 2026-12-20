import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
// Jamais de vraie annonce Discord depuis un test.
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));

if (!TEST_DATABASE_URL) console.warn("[tcg-fragments] Postgres local absent : intégrations SKIPPÉES.");

type Rarity = "COMMON" | "RARE" | "EPIC" | "LEGENDARY";

describe.skipIf(!TEST_DATABASE_URL)("TCG : doublons, recyclage et fabrication (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./fragment-service");
  let serial = 0;
  let communityId: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./fragment-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("TCG_ENABLED", "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const makeUser = async (cId: string | null = communityId) => {
    const u = await db.user.create({ data: { discordId: `frag-${++serial}`, discordName: `Joueur ${serial}` } });
    if (cId) await db.membership.create({ data: { communityId: cId, userId: u.id, status: "ACTIVE" } });
    return u;
  };
  const makeCard = (rarity: Rarity, active = true) => db.card.create({ data: { code: `card-${++serial}`, name: `Carte ${serial}`, rarity, active } });
  const own = (userId: string, cardId: string, quantity: number, cId = communityId) =>
    db.cardInventory.create({ data: { communityId: cId, userId, cardId, quantity } });
  const fragments = async (userId: string, rarity: Rarity, cId = communityId) =>
    (await db.fragmentBalance.findUnique({ where: { communityId_userId_rarity: { communityId: cId, userId, rarity } } }))?.amount ?? 0;
  const qty = async (userId: string, cardId: string, cId = communityId) =>
    (await db.cardInventory.findUnique({ where: { communityId_userId_cardId: { communityId: cId, userId, cardId } } }))?.quantity ?? 0;
  const giveFragments = (userId: string, rarity: Rarity, amount: number) =>
    db.fragmentBalance.create({ data: { communityId, userId, rarity, amount } });

  it("interrupteur éteint : rien n'est recyclé ni fabriqué, rien n'est écrit", async () => {
    vi.stubEnv("TCG_ENABLED", "");
    const u = await makeUser();
    const card = await makeCard("COMMON");
    await own(u.id, card.id, 3);
    await giveFragments(u.id, "COMMON", 50);
    expect(await svc.recycleDuplicates(u.id, communityId, card.id)).toMatchObject({ ok: false });
    expect(await svc.craftCard(u.id, communityId, card.id)).toMatchObject({ ok: false });
    expect(await svc.getFragmentState(u.id, communityId)).toEqual({ enabled: false, fragments: {} });
    expect(await qty(u.id, card.id)).toBe(3);
    expect(await fragments(u.id, "COMMON")).toBe(50);
  });

  describe("recyclage", () => {
    it.each([["COMMON", 1], ["RARE", 5], ["EPIC", 20], ["LEGENDARY", 100]] as const)("un doublon %s donne %i fragment(s) de sa rareté", async (rarity, value) => {
      const u = await makeUser();
      const card = await makeCard(rarity);
      await own(u.id, card.id, 2);
      expect(await svc.recycleDuplicates(u.id, communityId, card.id)).toMatchObject({ ok: true, fragments: value, rarity, remaining: 1 });
      expect(await fragments(u.id, rarity)).toBe(value);
      expect(await qty(u.id, card.id)).toBe(1);
    });

    it("jamais la dernière copie, ni une carte non possédée", async () => {
      const u = await makeUser();
      const card = await makeCard("RARE");
      const other = await makeCard("RARE");
      await own(u.id, card.id, 1);
      expect(await svc.recycleDuplicates(u.id, communityId, card.id)).toMatchObject({ ok: false });
      expect(await svc.recycleDuplicates(u.id, communityId, card.id, "ALL")).toMatchObject({ ok: false });
      expect(await svc.recycleDuplicates(u.id, communityId, other.id)).toMatchObject({ ok: false });
      expect(await svc.recycleDuplicates(u.id, communityId, "inconnue")).toMatchObject({ ok: false });
      expect(await qty(u.id, card.id)).toBe(1);
      expect(await db.fragmentBalance.count()).toBe(0);
    });

    it("plusieurs copies d'un coup, et « ALL » garde exactement une copie", async () => {
      const u = await makeUser();
      const card = await makeCard("EPIC");
      await own(u.id, card.id, 5);
      expect(await svc.recycleDuplicates(u.id, communityId, card.id, 2)).toMatchObject({ ok: true, fragments: 40, remaining: 3 });
      expect(await svc.recycleDuplicates(u.id, communityId, card.id, 3)).toMatchObject({ ok: false });
      expect(await svc.recycleDuplicates(u.id, communityId, card.id, "ALL")).toMatchObject({ ok: true, recycled: 2, fragments: 40, remaining: 1 });
      expect(await fragments(u.id, "EPIC")).toBe(80);
      expect(await qty(u.id, card.id)).toBe(1);
    });

    it("recycler une carte désactivée reste permis", async () => {
      const u = await makeUser();
      const card = await makeCard("COMMON", false);
      await own(u.id, card.id, 2);
      expect(await svc.recycleDuplicates(u.id, communityId, card.id)).toMatchObject({ ok: true });
    });

    it("concurrence : 6 recyclages simultanés sur 3 copies n'en passent que 2, la dernière reste", async () => {
      const u = await makeUser();
      const card = await makeCard("RARE");
      await own(u.id, card.id, 3);
      const results = await Promise.all(Array.from({ length: 6 }, () => svc.recycleDuplicates(u.id, communityId, card.id)));
      expect(results.filter((r) => r.ok)).toHaveLength(2);
      expect(await qty(u.id, card.id)).toBe(1);
      expect(await fragments(u.id, "RARE")).toBe(10);
    });

    it("refuse un non-membre", async () => {
      const outsider = await makeUser(null);
      const card = await makeCard("COMMON");
      await own(outsider.id, card.id, 3);
      expect(await svc.recycleDuplicates(outsider.id, communityId, card.id)).toMatchObject({ ok: false });
      expect(await qty(outsider.id, card.id)).toBe(3);
    });
  });

  describe("fabrication", () => {
    it.each([["COMMON", 10], ["RARE", 50], ["EPIC", 200], ["LEGENDARY", 1000]] as const)("une carte %s coûte %i fragments de sa rareté", async (rarity, cost) => {
      const u = await makeUser();
      const card = await makeCard(rarity);
      await giveFragments(u.id, rarity, cost + 7);
      expect(await svc.craftCard(u.id, communityId, card.id)).toMatchObject({ ok: true, cost, fragmentsLeft: 7, quantity: 1, isNew: true });
      expect(await qty(u.id, card.id)).toBe(1);
      expect(await fragments(u.id, rarity)).toBe(7);
    });

    it("solde insuffisant ou fragments d'une AUTRE rareté : refus, rien ne change", async () => {
      const u = await makeUser();
      const card = await makeCard("RARE");
      await giveFragments(u.id, "RARE", 49);
      await giveFragments(u.id, "COMMON", 5000);
      expect(await svc.craftCard(u.id, communityId, card.id)).toMatchObject({ ok: false });
      expect(await fragments(u.id, "RARE")).toBe(49);
      expect(await fragments(u.id, "COMMON")).toBe(5000);
      expect(await qty(u.id, card.id)).toBe(0);
    });

    it("carte inconnue ou retirée du catalogue : refus sans débit", async () => {
      const u = await makeUser();
      const retired = await makeCard("COMMON", false);
      await giveFragments(u.id, "COMMON", 100);
      expect(await svc.craftCard(u.id, communityId, retired.id)).toMatchObject({ ok: false });
      expect(await svc.craftCard(u.id, communityId, "inconnue")).toMatchObject({ ok: false });
      expect(await fragments(u.id, "COMMON")).toBe(100);
    });

    it("fabriquer une carte déjà possédée ajoute une copie (isNew faux)", async () => {
      const u = await makeUser();
      const card = await makeCard("COMMON");
      await own(u.id, card.id, 1);
      await giveFragments(u.id, "COMMON", 10);
      expect(await svc.craftCard(u.id, communityId, card.id)).toMatchObject({ ok: true, quantity: 2, isNew: false });
    });

    it("concurrence : 4 fabrications simultanées avec des fragments pour une seule, jamais de solde négatif", async () => {
      const u = await makeUser();
      const card = await makeCard("COMMON");
      await giveFragments(u.id, "COMMON", 15);
      const results = await Promise.all(Array.from({ length: 4 }, () => svc.craftCard(u.id, communityId, card.id)));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await fragments(u.id, "COMMON")).toBe(5);
      expect(await qty(u.id, card.id)).toBe(1);
    });

    it("cycle complet : recycler des doublons communs puis fabriquer une carte précise", async () => {
      const u = await makeUser();
      const spare = await makeCard("COMMON");
      const wanted = await makeCard("COMMON");
      await own(u.id, spare.id, 11);
      expect(await svc.recycleDuplicates(u.id, communityId, spare.id, "ALL")).toMatchObject({ ok: true, fragments: 10 });
      expect(await svc.craftCard(u.id, communityId, wanted.id)).toMatchObject({ ok: true, fragmentsLeft: 0 });
      expect(await svc.getFragmentState(u.id, communityId)).toEqual({ enabled: true, fragments: { COMMON: 0 } });
    });

    it("les fragments d'une communauté ne servent pas dans une autre", async () => {
      const other = await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } });
      const u = await makeUser();
      await db.membership.create({ data: { communityId: other.id, userId: u.id, status: "ACTIVE" } });
      const card = await makeCard("COMMON");
      await db.fragmentBalance.create({ data: { communityId: other.id, userId: u.id, rarity: "COMMON", amount: 99 } });
      expect(await svc.craftCard(u.id, communityId, card.id)).toMatchObject({ ok: false });
      expect(await fragments(u.id, "COMMON", other.id)).toBe(99);
    });
  });
});
