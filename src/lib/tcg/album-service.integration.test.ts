import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[tcg-album] Postgres local absent : intégrations SKIPPÉES.");

type Rarity = "COMMON" | "RARE" | "EPIC" | "LEGENDARY" | "MYTHIC" | "SUMMIT";

describe.skipIf(!TEST_DATABASE_URL)("TCG : album (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./album-service");
  let serial = 0;
  let communityId: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./album-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("TCG_USAGES_ENABLED", "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const makeUser = async (cId: string | null = communityId) => {
    const u = await db.user.create({ data: { discordId: `alb-${++serial}`, discordName: `Joueur ${serial}` } });
    if (cId) await db.membership.create({ data: { communityId: cId, userId: u.id, status: "ACTIVE" } });
    return u;
  };
  const makeCard = (rarity: Rarity, code: string, extra: { active?: boolean; setCode?: string; metadata?: object } = {}) =>
    db.card.create({ data: { code, name: `Carte ${code}`, rarity, ...extra } });
  const give = (userId: string, cardId: string, quantity: number, cId = communityId) =>
    db.cardInventory.create({ data: { communityId: cId, userId, cardId, quantity } });

  describe("interrupteurs", () => {
    it.each([
      ["TCG_ENABLED", ""],
      ["TCG_USAGES_ENABLED", ""],
    ])("%s éteint : résultat vide explicite, rien n'est lu", async (name, value) => {
      const u = await makeUser();
      const card = await makeCard("COMMON", "a");
      await give(u.id, card.id, 2);
      vi.stubEnv(name, value);
      const album = await svc.getAlbum(u.id, communityId);
      expect(album).toMatchObject({ state: "disabled", enabled: false, entries: [], page: { total: 0, hasMore: false } });
      expect(album.totals.overall).toEqual({ owned: 0, total: 0, percent: 0 });
      expect(await svc.getAlbumSummary(u.id, communityId)).toMatchObject({ state: "disabled", enabled: false });
    });
  });

  describe("contenu et tri", () => {
    it("liste les cartes actives avec la quantité possédée (0 = non possédée), triées par rareté puis code", async () => {
      const u = await makeUser();
      const l1 = await makeCard("LEGENDARY", "l-01");
      const c2 = await makeCard("COMMON", "c-02");
      await makeCard("COMMON", "c-01");
      await makeCard("EPIC", "e-01");
      await makeCard("RARE", "r-01");
      await give(u.id, c2.id, 3);
      await give(u.id, l1.id, 1);
      const album = await svc.getAlbum(u.id, communityId);
      expect(album.state).toBe("ok");
      expect(album.entries.map((e) => [e.code, e.quantity, e.owned])).toEqual([
        ["c-01", 0, false], ["c-02", 3, true], ["r-01", 0, false], ["e-01", 0, false], ["l-01", 1, true],
      ]);
    });

    it("une carte à quantité 0 dans l'inventaire n'est pas possédée", async () => {
      const u = await makeUser();
      const card = await makeCard("COMMON", "a");
      await give(u.id, card.id, 0);
      const album = await svc.getAlbum(u.id, communityId);
      expect(album.entries[0]).toMatchObject({ quantity: 0, owned: false });
      expect(album.totals.overall.owned).toBe(0);
    });

    it("Mythique et Sommet : cartes créables et possédées, renvoyées en dernier dans l'ordre croissant, avec leurs totaux", async () => {
      const u = await makeUser();
      const summit = await makeCard("SUMMIT", "s-01");
      const mythic = await makeCard("MYTHIC", "m-01");
      await makeCard("MYTHIC", "m-02");
      const legendary = await makeCard("LEGENDARY", "l-01");
      await makeCard("COMMON", "c-01");
      await give(u.id, summit.id, 1);
      await give(u.id, mythic.id, 2);
      await give(u.id, legendary.id, 1);
      const album = await svc.getAlbum(u.id, communityId);
      expect(album.entries.map((e) => [e.code, e.rarity, e.owned])).toEqual([
        ["c-01", "COMMON", false], ["l-01", "LEGENDARY", true], ["m-01", "MYTHIC", true], ["m-02", "MYTHIC", false], ["s-01", "SUMMIT", true],
      ]);
      expect(album.totals.byRarity.MYTHIC).toEqual({ owned: 1, total: 2, percent: 50 });
      expect(album.totals.byRarity.SUMMIT).toEqual({ owned: 1, total: 1, percent: 100 });
      expect(album.totals.overall).toEqual({ owned: 3, total: 5, percent: 60 });
      expect((await svc.getAlbum(u.id, communityId, { rarity: "SUMMIT" })).entries.map((e) => e.code)).toEqual(["s-01"]);
    });

    it("totaux par rareté et global, complétion arrondie vers le bas", async () => {
      const u = await makeUser();
      const cards = [
        await makeCard("COMMON", "c1"), await makeCard("COMMON", "c2"), await makeCard("COMMON", "c3"),
        await makeCard("RARE", "r1"), await makeCard("EPIC", "e1"),
      ];
      await give(u.id, cards[0].id, 2);
      await give(u.id, cards[3].id, 1);
      const { totals } = await svc.getAlbum(u.id, communityId);
      expect(totals.byRarity.COMMON).toEqual({ owned: 1, total: 3, percent: 33 });
      expect(totals.byRarity.RARE).toEqual({ owned: 1, total: 1, percent: 100 });
      expect(totals.byRarity.EPIC).toEqual({ owned: 0, total: 1, percent: 0 });
      expect(totals.byRarity.LEGENDARY).toEqual({ owned: 0, total: 0, percent: 0 });
      expect(totals.overall).toEqual({ owned: 2, total: 5, percent: 40 });
    });

    it("catalogue vide : album vide, totaux à zéro", async () => {
      const u = await makeUser();
      const album = await svc.getAlbum(u.id, communityId);
      expect(album).toMatchObject({ state: "ok", entries: [], page: { total: 0, hasMore: false } });
      expect(album.totals.overall).toEqual({ owned: 0, total: 0, percent: 0 });
    });

    it("expose les métadonnées libres du catalogue", async () => {
      const u = await makeUser();
      await makeCard("COMMON", "a", { metadata: { illustration: "x.png" } });
      expect((await svc.getAlbum(u.id, communityId)).entries[0].metadata).toEqual({ illustration: "x.png" });
    });
  });

  describe("cartes désactivées", () => {
    it("affichées seulement si possédées, et jamais comptées dans les totaux", async () => {
      const u = await makeUser();
      const active = await makeCard("COMMON", "a-active");
      const offOwned = await makeCard("COMMON", "b-off-owned", { active: false });
      await makeCard("COMMON", "c-off-unowned", { active: false });
      await give(u.id, active.id, 1);
      await give(u.id, offOwned.id, 2);
      const album = await svc.getAlbum(u.id, communityId);
      expect(album.entries.map((e) => [e.code, e.active, e.quantity])).toEqual([["a-active", true, 1], ["b-off-owned", false, 2]]);
      expect(album.page.total).toBe(2);
      expect(album.totals.overall).toEqual({ owned: 1, total: 1, percent: 100 });
    });
  });

  describe("filtres et pagination", () => {
    it("filtre par rareté, par set et « possédées seulement » sans toucher aux totaux", async () => {
      const u = await makeUser();
      const a = await makeCard("COMMON", "a", { setCode: "mc" });
      await makeCard("COMMON", "b", { setCode: "cs" });
      const c = await makeCard("RARE", "c", { setCode: "mc" });
      await give(u.id, a.id, 1);
      await give(u.id, c.id, 1);
      expect((await svc.getAlbum(u.id, communityId, { rarity: "COMMON" })).entries.map((e) => e.code)).toEqual(["a", "b"]);
      expect((await svc.getAlbum(u.id, communityId, { setCode: "mc" })).entries.map((e) => e.code)).toEqual(["a", "c"]);
      const owned = await svc.getAlbum(u.id, communityId, { ownedOnly: true, rarity: "RARE" });
      expect(owned.entries.map((e) => e.code)).toEqual(["c"]);
      expect(owned.totals.overall).toEqual({ owned: 2, total: 3, percent: 66 });
    });

    it("une rareté inconnue donne une liste vide, pas tout le catalogue", async () => {
      const u = await makeUser();
      await makeCard("COMMON", "a");
      const album = await svc.getAlbum(u.id, communityId, { rarity: "LEGENDAIRE" as never });
      expect(album.entries).toEqual([]);
      expect(album.totals.overall.total).toBe(1);
    });

    it("pagine (limit/offset), total et hasMore", async () => {
      const u = await makeUser();
      for (let i = 1; i <= 5; i++) await makeCard("COMMON", `c${i}`);
      const p1 = await svc.getAlbum(u.id, communityId, { limit: 2 });
      expect(p1.entries.map((e) => e.code)).toEqual(["c1", "c2"]);
      expect(p1.page).toEqual({ limit: 2, offset: 0, total: 5, hasMore: true });
      const p3 = await svc.getAlbum(u.id, communityId, { limit: 2, offset: 4 });
      expect(p3.entries.map((e) => e.code)).toEqual(["c5"]);
      expect(p3.page).toMatchObject({ total: 5, hasMore: false });
      expect(p3.totals.overall.total).toBe(5);
    });

    it("plafonne la taille de page", async () => {
      const u = await makeUser();
      expect((await svc.getAlbum(u.id, communityId, { limit: 100_000 })).page.limit).toBe(200);
    });
  });

  describe("isolation", () => {
    it("ne montre jamais l'inventaire d'un autre joueur", async () => {
      const a = await makeUser();
      const b = await makeUser();
      const card = await makeCard("COMMON", "a");
      await give(b.id, card.id, 4);
      const album = await svc.getAlbum(a.id, communityId);
      expect(album.entries[0]).toMatchObject({ quantity: 0, owned: false });
      expect(album.totals.overall.owned).toBe(0);
      expect((await svc.getAlbum(b.id, communityId)).entries[0].quantity).toBe(4);
    });

    it("isole par communauté : les cartes d'une autre communauté ne comptent pas", async () => {
      const other = await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE", discordGuildId: "g-autre" } });
      const u = await makeUser();
      await db.membership.create({ data: { communityId: other.id, userId: u.id, status: "ACTIVE" } });
      const card = await makeCard("RARE", "r1");
      await give(u.id, card.id, 2, other.id);
      const here = await svc.getAlbum(u.id, communityId);
      expect(here.entries[0]).toMatchObject({ quantity: 0, owned: false });
      expect(here.totals.overall.owned).toBe(0);
      const there = await svc.getAlbum(u.id, other.id);
      expect(there.entries[0]).toMatchObject({ quantity: 2, owned: true });
      expect(there.totals.overall).toEqual({ owned: 1, total: 1, percent: 100 });
    });

    it("un non-membre n'obtient rien, ni inventaire ni liste", async () => {
      const outsider = await makeUser(null);
      const card = await makeCard("COMMON", "a");
      await give(outsider.id, card.id, 1);
      const album = await svc.getAlbum(outsider.id, communityId);
      expect(album).toMatchObject({ state: "not_member", entries: [] });
      expect(await svc.getAlbumSummary(outsider.id, communityId)).toMatchObject({ state: "not_member" });
    });

    it("un membre retiré (non ACTIF) n'obtient rien", async () => {
      const u = await makeUser();
      await db.membership.updateMany({ where: { userId: u.id }, data: { status: "REMOVED" } });
      expect(await svc.getAlbum(u.id, communityId)).toMatchObject({ state: "not_member" });
    });
  });

  describe("résumé (totaux seulement)", () => {
    it("ne contient aucune carte ni quantité", async () => {
      const u = await makeUser();
      const a = await makeCard("COMMON", "a");
      await makeCard("COMMON", "b");
      await give(u.id, a.id, 3);
      const summary = await svc.getAlbumSummary(u.id, communityId);
      expect(summary.state).toBe("ok");
      expect(summary.totals.overall).toEqual({ owned: 1, total: 2, percent: 50 });
      expect(Object.keys(summary).sort()).toEqual(["enabled", "state", "totals"]);
    });
  });

  it("lecture seule : aucune écriture dans l'inventaire", async () => {
    const u = await makeUser();
    const card = await makeCard("COMMON", "a");
    await give(u.id, card.id, 2);
    await svc.getAlbum(u.id, communityId);
    await svc.getAlbumSummary(u.id, communityId);
    expect(await db.cardInventory.count()).toBe(1);
    expect((await db.cardInventory.findFirstOrThrow()).quantity).toBe(2);
  });
});
