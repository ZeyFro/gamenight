import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { friendPairKey } from "@/lib/friends-rules";
import { CRAFT_FRAGMENT_COST, TRADE_DAILY_CAP } from "@/lib/tcg/duplicate-rules";
import { boosterDayKey } from "@/lib/tcg/booster-rules";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));

if (!TEST_DATABASE_URL) console.warn("[tcg-duplicates] Postgres local absent : intégrations SKIPPÉES.");

type Rarity = "COMMON" | "RARE" | "EPIC" | "LEGENDARY" | "MYTHIC" | "SUMMIT";

/** Dernier minuit Europe/Paris avant `nowMs` (instant du premier changement de jour Paris), trouvé à la minute près. */
function lastParisMidnightMs(nowMs: number): number {
  let ms = Math.floor(nowMs / 60_000) * 60_000;
  const today = boosterDayKey(new Date(ms));
  while (boosterDayKey(new Date(ms - 60_000)) === today) ms -= 60_000;
  return ms;
}

describe.skipIf(!TEST_DATABASE_URL)("TCG : doublons (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./duplicate-service");
  let serial = 0;
  let communityId: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./duplicate-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User", "RateLimitWindow" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("TCG_ENABLED", "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const makeUser = async (cId: string | null = communityId) => {
    const u = await db.user.create({ data: { discordId: `dup-${++serial}`, discordName: `Joueur ${serial}` } });
    if (cId) await db.membership.create({ data: { communityId: cId, userId: u.id, status: "ACTIVE" } });
    return u;
  };
  const makeCard = (rarity: Rarity, extra: { active?: boolean; metadata?: object; setCode?: string } = {}) =>
    db.card.create({ data: { code: `card-${++serial}`, name: `Carte ${serial}`, rarity, ...extra } });
  const give = (userId: string, cardId: string, quantity: number, cId = communityId) =>
    db.cardInventory.create({ data: { communityId: cId, userId, cardId, quantity } });
  const qty = async (userId: string, cardId: string, cId = communityId) =>
    (await db.cardInventory.findUnique({ where: { communityId_userId_cardId: { communityId: cId, userId, cardId } } }))?.quantity ?? 0;
  const frags = async (userId: string, rarity: Rarity, cId = communityId) =>
    (await db.fragmentBalance.findUnique({ where: { communityId_userId_rarity: { communityId: cId, userId, rarity } } }))?.amount ?? 0;
  const giveFrags = (userId: string, rarity: Rarity, amount: number) =>
    db.fragmentBalance.create({ data: { communityId, userId, rarity, amount } });
  const befriend = (a: string, b: string, status: "ACCEPTED" | "PENDING" | "DECLINED" = "ACCEPTED") =>
    db.friendship.create({ data: { requesterId: a, addresseeId: b, pairKey: friendPairKey(a, b), status } });

  /** Fabrique dans le jeu des cartes sans `setCode`, celui de `makeCard` par défaut. */
  const craft = (userId: string, rarity: Rarity, gameKey = "autres", cId = communityId, rng?: () => number) =>
    svc.craftMissingCard(userId, cId, { gameKey, rarity }, rng);

  describe("interrupteur éteint", () => {
    it("rien n'est recyclé, fabriqué ni échangé", async () => {
      const a = await makeUser();
      const b = await makeUser();
      await befriend(a.id, b.id);
      const c1 = await makeCard("COMMON");
      const c2 = await makeCard("COMMON");
      await give(a.id, c1.id, 3);
      await give(b.id, c2.id, 3);
      await giveFrags(a.id, "COMMON", 50);
      vi.stubEnv("TCG_ENABLED", "");
      expect(await svc.recycleDuplicates(a.id, communityId, c1.id)).toMatchObject({ ok: false });
      // c2 manque et les fragments suffisent : seul l'interrupteur bloque.
      expect(await craft(a.id, "COMMON")).toMatchObject({ ok: false });
      expect(await qty(a.id, c2.id)).toBe(0);
      expect(await db.communityMemberStats.count()).toBe(0);
      expect(await svc.executeCardTrade({ initiatorId: a.id, partnerId: b.id, communityId, offeredCardId: c1.id, requestedCardId: c2.id })).toMatchObject({ ok: false });
      expect(await qty(a.id, c1.id)).toBe(3);
      expect(await frags(a.id, "COMMON")).toBe(50);
      expect(await db.rateLimitWindow.count()).toBe(0);
    });
  });

  describe("recyclage", () => {
    it.each([["COMMON", 1], ["RARE", 5], ["EPIC", 20], ["LEGENDARY", 100]] as const)("un doublon %s donne %i fragment(s) et on garde 1 exemplaire", async (rarity, gain) => {
      const u = await makeUser();
      const card = await makeCard(rarity);
      await give(u.id, card.id, 2);
      const result = await svc.recycleDuplicates(u.id, communityId, card.id);
      expect(result).toMatchObject({ ok: true, recycled: 1, fragmentsGained: gain, fragments: gain, copiesLeft: 1 });
      expect(await qty(u.id, card.id)).toBe(1);
      expect(await frags(u.id, rarity)).toBe(gain);
    });

    it("recycler N doublons d'un coup", async () => {
      const u = await makeUser();
      const card = await makeCard("RARE");
      await give(u.id, card.id, 5);
      expect(await svc.recycleDuplicates(u.id, communityId, card.id, 4)).toMatchObject({ ok: true, fragmentsGained: 20, copiesLeft: 1 });
      expect(await qty(u.id, card.id)).toBe(1);
    });

    it("refuse sans doublon, au-delà des doublons, une carte inconnue, un nombre invalide ou un non-membre, sans rien écrire", async () => {
      const u = await makeUser();
      const outsider = await makeUser(null);
      const card = await makeCard("COMMON");
      await give(u.id, card.id, 1);
      await give(outsider.id, card.id, 5);
      expect(await svc.recycleDuplicates(u.id, communityId, card.id)).toMatchObject({ ok: false });
      await db.cardInventory.update({ where: { communityId_userId_cardId: { communityId, userId: u.id, cardId: card.id } }, data: { quantity: 3 } });
      expect(await svc.recycleDuplicates(u.id, communityId, card.id, 3)).toMatchObject({ ok: false });
      expect(await svc.recycleDuplicates(u.id, communityId, "inconnue")).toMatchObject({ ok: false });
      expect(await svc.recycleDuplicates(u.id, communityId, card.id, 0)).toMatchObject({ ok: false });
      expect(await svc.recycleDuplicates(u.id, communityId, card.id, 1.5)).toMatchObject({ ok: false });
      expect(await svc.recycleDuplicates(outsider.id, communityId, card.id)).toMatchObject({ ok: false });
      expect(await qty(u.id, card.id)).toBe(3);
      expect(await qty(outsider.id, card.id)).toBe(5);
      expect(await db.fragmentBalance.count()).toBe(0);
    });

    it("double clic simultané : jamais la dernière copie", async () => {
      const u = await makeUser();
      const card = await makeCard("COMMON");
      await give(u.id, card.id, 2);
      const results = await Promise.all([1, 2, 3, 4].map(() => svc.recycleDuplicates(u.id, communityId, card.id)));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await qty(u.id, card.id)).toBe(1);
      expect(await frags(u.id, "COMMON")).toBe(1);
    });

    it("isolé par communauté : les copies d'une autre communauté ne comptent pas", async () => {
      const other = await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } });
      const u = await makeUser();
      await db.membership.create({ data: { communityId: other.id, userId: u.id, status: "ACTIVE" } });
      const card = await makeCard("COMMON");
      await give(u.id, card.id, 5, other.id);
      await give(u.id, card.id, 1);
      expect(await svc.recycleDuplicates(u.id, communityId, card.id)).toMatchObject({ ok: false });
      expect(await svc.recycleDuplicates(u.id, other.id, card.id, 2)).toMatchObject({ ok: true });
      expect(await frags(u.id, "COMMON", other.id)).toBe(2);
      expect(await frags(u.id, "COMMON")).toBe(0);
      expect(await qty(u.id, card.id)).toBe(1);
    });
  });

  describe("Mythique et Sommet : sans barème de fragments", () => {
    it.each(["MYTHIC", "SUMMIT"] as const)("une carte %s se crée et se possède, mais son recyclage est refusé sans aucune écriture", async (rarity) => {
      const u = await makeUser();
      const card = await makeCard(rarity);
      await give(u.id, card.id, 3);
      expect(await svc.recycleDuplicates(u.id, communityId, card.id)).toEqual({ ok: false, error: "Cette rareté ne peut pas encore être recyclée." });
      expect(await qty(u.id, card.id)).toBe(3);
      expect(await db.fragmentBalance.count()).toBe(0);
    });

    it.each(["MYTHIC", "SUMMIT"] as const)("une carte %s n'est jamais fabricable, même avec des fragments", async (rarity) => {
      const u = await makeUser();
      const card = await makeCard(rarity);
      await giveFrags(u.id, "LEGENDARY", 100_000);
      expect(await craft(u.id, rarity)).toEqual({ ok: false, error: "Cette rareté ne peut pas être fabriquée." });
      expect(await qty(u.id, card.id)).toBe(0);
      expect(await frags(u.id, "LEGENDARY")).toBe(100_000);
    });

    it("les soldes de fragments n'ont que les quatre raretés à barème", async () => {
      const u = await makeUser();
      await giveFrags(u.id, "EPIC", 7);
      expect(await svc.getFragmentBalances(u.id, communityId)).toEqual({ COMMON: 0, RARE: 0, EPIC: 7, LEGENDARY: 0 });
    });

    it.each(["MYTHIC", "SUMMIT"] as const)("échange de cartes %s : règles inchangées (même rareté, doublons, amis)", async (rarity) => {
      const a = await makeUser();
      const b = await makeUser();
      await befriend(a.id, b.id);
      const ca = await makeCard(rarity);
      const cb = await makeCard(rarity);
      await give(a.id, ca.id, 2);
      await give(b.id, cb.id, 2);
      expect(await svc.executeCardTrade({ initiatorId: a.id, partnerId: b.id, communityId, offeredCardId: ca.id, requestedCardId: cb.id })).toMatchObject({ ok: true, rarity });
      expect(await qty(a.id, cb.id)).toBe(1);
      expect(await qty(b.id, ca.id)).toBe(1);
      const other = await makeCard(rarity === "MYTHIC" ? "SUMMIT" : "MYTHIC");
      await give(b.id, other.id, 2);
      expect(await svc.executeCardTrade({ initiatorId: a.id, partnerId: b.id, communityId, offeredCardId: ca.id, requestedCardId: other.id })).toMatchObject({ ok: false });
    });
  });

  describe("fabrication au hasard d'une carte manquante", () => {
    /** Attend un refus et vérifie que ni les fragments ni l'inventaire n'ont bougé. */
    const expectRefused = async (attempt: () => ReturnType<typeof craft>): Promise<string> => {
      const snapshot = async () => JSON.stringify([
        await db.fragmentBalance.findMany({ orderBy: [{ communityId: "asc" }, { userId: "asc" }, { rarity: "asc" }] }),
        await db.cardInventory.findMany({ orderBy: [{ communityId: "asc" }, { userId: "asc" }, { cardId: "asc" }] }),
      ]);
      const before = await snapshot();
      const result = await attempt();
      if (result.ok) throw new Error("refus attendu");
      expect(await snapshot()).toBe(before);
      return result.error;
    };

    it.each(["COMMON", "RARE", "EPIC", "LEGENDARY"] as const)("rareté %s : la carte manquante arrive en un exemplaire, au coût de 10 fois le recyclage", async (rarity) => {
      const u = await makeUser();
      const card = await makeCard(rarity);
      const cost = CRAFT_FRAGMENT_COST[rarity] as number;
      await giveFrags(u.id, rarity, cost + 3);
      expect(await craft(u.id, rarity)).toMatchObject({ ok: true, card: { cardId: card.id, code: card.code, name: card.name, rarity }, cost, fragments: 3 });
      expect(await qty(u.id, card.id)).toBe(1);
      expect(await frags(u.id, rarity)).toBe(3);
    });

    it("tire toutes les manquantes, et rien d'autre : ni possédée, exclusive, inactive, autre rareté, ni autre jeu", async () => {
      const u = await makeUser();
      const wanted = [];
      for (let i = 0; i < 6; i += 1) wanted.push(await makeCard("RARE", { setCode: "jeu-a" }));
      const owned = await makeCard("RARE", { setCode: "jeu-a" });
      await give(u.id, owned.id, 1);
      const zero = await makeCard("RARE", { setCode: "jeu-a" }); // ligne d'inventaire à 0 : manquante
      await give(u.id, zero.id, 0);
      await makeCard("RARE", { setCode: "jeu-a", metadata: { exclusive: true } });
      await makeCard("RARE", { setCode: "jeu-a", active: false });
      await makeCard("RARE", { setCode: "jeu-b" });
      await makeCard("RARE");
      for (const rarity of ["COMMON", "EPIC", "LEGENDARY", "MYTHIC", "SUMMIT"] as const) await makeCard(rarity, { setCode: "jeu-a" });
      await giveFrags(u.id, "RARE", 50 * 20);
      const drawn: string[] = [];
      for (let i = 0; i < 7; i += 1) {
        const result = await craft(u.id, "RARE", "jeu-a");
        if (!result.ok) throw new Error(result.error);
        drawn.push(result.card.cardId);
      }
      expect([...drawn].sort()).toEqual([...wanted, zero].map((card) => card.id).sort());
      expect(await expectRefused(() => craft(u.id, "RARE", "jeu-a"))).toContain("Il ne te manque aucune carte à fabriquer");
      expect(await frags(u.id, "RARE")).toBe(50 * 13);
      for (const id of [...drawn, owned.id]) expect(await qty(u.id, id)).toBe(1);
    });

    it("le générateur choisit la carte, à parts égales : chaque tranche désigne une manquante différente", async () => {
      const cards = [];
      for (let i = 0; i < 4; i += 1) cards.push(await makeCard("COMMON"));
      const picked = new Set<string>();
      for (const value of [0, 0.25, 0.5, 0.999]) {
        const u = await makeUser();
        await giveFrags(u.id, "COMMON", 10);
        const result = await craft(u.id, "COMMON", "autres", communityId, () => value);
        if (result.ok) picked.add(result.card.cardId);
      }
      expect([...picked].sort()).toEqual(cards.map((card) => card.id).sort());
    });

    it("seulement des exclusives manquantes : refus sans débit, avec leur nombre pour le jeu", async () => {
      const u = await makeUser();
      const owned = await makeCard("COMMON");
      await give(u.id, owned.id, 1);
      const secrets = [await makeCard("COMMON", { metadata: { exclusive: true } }), await makeCard("EPIC", { metadata: { exclusive: true } })];
      await giveFrags(u.id, "COMMON", 500);
      const error = await expectRefused(() => craft(u.id, "COMMON"));
      expect(error).toContain("Il te manque encore 2 cartes exclusives de ce jeu");
      for (const secret of secrets) for (const value of [secret.id, secret.code, secret.name]) expect(error).not.toContain(value);
      await give(u.id, secrets[1].id, 1);
      expect(await expectRefused(() => craft(u.id, "COMMON"))).toContain("1 carte exclusive de ce jeu");
    });

    it("« exclusive » a le même sens en SQL que `isExclusiveCard` : le booléen true, rien d'autre", async () => {
      const { countCatalogue, listCraftableMissingIds } = await import("./catalogue-counts");
      const { isExclusiveCard } = await import("./duplicate-rules");
      const u = await makeUser();
      const cards = [];
      for (const metadata of [{ exclusive: true }, { exclusive: "true" }, { exclusive: 1 }, { exclusive: false }, { exclusive: null }, { exclusive: [true] }, {}, ["exclusive"], [{ exclusive: true }]]) {
        cards.push(await makeCard("COMMON", { metadata }));
      }
      const member = { userId: u.id, communityId };
      const regular = cards.filter((card) => !isExclusiveCard(card.metadata)).map((card) => card.id).sort();
      expect(regular).toHaveLength(cards.length - 1);
      expect((await listCraftableMissingIds(db, member, [""], "COMMON")).sort()).toEqual(regular);
      expect(await countCatalogue(db, member)).toEqual([{ setCode: "", rarity: "COMMON", game: null, count: cards.length, missingExclusive: 1, missingRegular: regular.length }]);
    });

    it("fragments insuffisants, ou d'une autre rareté : refus sans débit", async () => {
      const u = await makeUser();
      await makeCard("RARE");
      await giveFrags(u.id, "COMMON", 1000);
      expect(await expectRefused(() => craft(u.id, "RARE"))).toBe("Fragments insuffisants : cette fabrication coûte 50 fragments, tu en as 0.");
      await giveFrags(u.id, "RARE", 49);
      expect(await expectRefused(() => craft(u.id, "RARE"))).toContain("tu en as 49");
    });

    it("jeu inconnu et jeu importé mais pas activé : exactement la même réponse", async () => {
      const u = await makeUser();
      await makeCard("COMMON");
      await makeCard("COMMON", { setCode: "futur", active: false });
      await giveFrags(u.id, "COMMON", 500);
      const unknown = await expectRefused(() => craft(u.id, "COMMON", "inconnu"));
      expect(unknown).toBe("Ce jeu n'existe pas dans l'album.");
      for (const rarity of ["COMMON", "RARE"] as const) expect(await expectRefused(() => craft(u.id, rarity, "futur"))).toBe(unknown);
      expect(await expectRefused(() => craft(u.id, "MYTHIC", "futur"))).toBe(await expectRefused(() => craft(u.id, "MYTHIC", "inconnu")));
    });

    it("non-membre : refus sans écriture", async () => {
      const outsider = await makeUser(null);
      await makeCard("COMMON");
      await giveFrags(outsider.id, "COMMON", 500);
      expect(await expectRefused(() => craft(outsider.id, "COMMON"))).toContain("membre actif");
    });

    it("dernière carte manquante, fragments pour deux, appels simultanés : une fabrication, un débit", async () => {
      const u = await makeUser();
      const card = await makeCard("COMMON");
      await giveFrags(u.id, "COMMON", 20);
      const results = await Promise.all([1, 2, 3].map(() => craft(u.id, "COMMON")));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await frags(u.id, "COMMON")).toBe(10);
      expect(await qty(u.id, card.id)).toBe(1);
    });

    it("appels simultanés avec plusieurs manquantes : jamais deux fois la même carte, jamais sous zéro", async () => {
      const u = await makeUser();
      for (let i = 0; i < 5; i += 1) await makeCard("COMMON");
      await giveFrags(u.id, "COMMON", 35);
      const results = await Promise.all([1, 2, 3, 4].map(() => craft(u.id, "COMMON", "autres", communityId, () => 0)));
      const ids = results.flatMap((r) => (r.ok ? [r.card.cardId] : []));
      expect(ids).toHaveLength(3);
      expect(new Set(ids).size).toBe(3);
      expect(await frags(u.id, "COMMON")).toBe(5);
      expect(await db.cardInventory.findMany({ select: { quantity: true } })).toEqual([{ quantity: 1 }, { quantity: 1 }, { quantity: 1 }]);
    });

    it("isolé par communauté et par joueur : posséder la carte ailleurs, ou un autre joueur, ne change rien ici", async () => {
      const other = await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } });
      const u = await makeUser();
      const neighbour = await makeUser();
      await db.membership.create({ data: { communityId: other.id, userId: u.id, status: "ACTIVE" } });
      const card = await makeCard("COMMON");
      await give(u.id, card.id, 4, other.id);
      await give(neighbour.id, card.id, 2);
      await giveFrags(u.id, "COMMON", 10);
      await db.fragmentBalance.create({ data: { communityId: other.id, userId: u.id, rarity: "COMMON", amount: 300 } });
      expect(await expectRefused(() => craft(u.id, "COMMON", "autres", other.id))).toContain("Il ne te manque aucune carte");
      expect(await craft(u.id, "COMMON")).toMatchObject({ ok: true, fragments: 0 });
      expect(await qty(u.id, card.id)).toBe(1);
      expect(await qty(u.id, card.id, other.id)).toBe(4);
      expect(await frags(u.id, "COMMON", other.id)).toBe(300);
    });

    it("recycler puis fabriquer : le cycle ne crée pas de fragments", async () => {
      const u = await makeUser();
      const spent = await makeCard("COMMON");
      const wanted = await makeCard("COMMON");
      await give(u.id, spent.id, 11);
      expect(await svc.recycleDuplicates(u.id, communityId, spent.id, 10)).toMatchObject({ ok: true, fragments: 10 });
      expect(await craft(u.id, "COMMON")).toMatchObject({ ok: true, card: { cardId: wanted.id }, fragments: 0 });
    });
  });

  describe("échange", () => {
    const setup = async (rarity: Rarity = "RARE") => {
      const a = await makeUser();
      const b = await makeUser();
      await befriend(a.id, b.id);
      const ca = await makeCard(rarity);
      const cb = await makeCard(rarity);
      await give(a.id, ca.id, 2);
      await give(b.id, cb.id, 2);
      return { a, b, ca, cb, trade: (over: Partial<Parameters<typeof svc.executeCardTrade>[0]> = {}) =>
        svc.executeCardTrade({ initiatorId: a.id, partnerId: b.id, communityId, offeredCardId: ca.id, requestedCardId: cb.id, ...over }) };
    };

    it("deux amis échangent chacun un doublon de même rareté", async () => {
      const { a, b, ca, cb, trade } = await setup();
      expect(await trade()).toMatchObject({ ok: true, rarity: "RARE" });
      expect(await qty(a.id, ca.id)).toBe(1);
      expect(await qty(a.id, cb.id)).toBe(1);
      expect(await qty(b.id, cb.id)).toBe(1);
      expect(await qty(b.id, ca.id)).toBe(1);
    });

    it("refuse hors amitié acceptée, avec soi-même, deux raretés différentes, deux fois la même carte", async () => {
      const { a, b, ca, cb, trade } = await setup();
      const epic = await makeCard("EPIC");
      await give(b.id, epic.id, 2);
      const stranger = await makeUser();
      await give(stranger.id, cb.id, 2);
      const pending = await makeUser();
      await befriend(a.id, pending.id, "PENDING");
      await give(pending.id, cb.id, 2);
      expect(await trade({ partnerId: stranger.id })).toMatchObject({ ok: false });
      expect(await trade({ partnerId: pending.id })).toMatchObject({ ok: false });
      expect(await trade({ partnerId: a.id })).toMatchObject({ ok: false });
      expect(await trade({ requestedCardId: epic.id })).toMatchObject({ ok: false });
      expect(await trade({ requestedCardId: ca.id })).toMatchObject({ ok: false });
      expect(await qty(a.id, ca.id)).toBe(2);
      expect(await qty(b.id, cb.id)).toBe(2);
      expect(await db.rateLimitWindow.count()).toBe(0);
    });

    it("jamais la dernière copie, d'un côté comme de l'autre", async () => {
      const { a, b, ca, cb, trade } = await setup();
      await db.cardInventory.update({ where: { communityId_userId_cardId: { communityId, userId: a.id, cardId: ca.id } }, data: { quantity: 1 } });
      expect(await trade()).toMatchObject({ ok: false });
      await db.cardInventory.update({ where: { communityId_userId_cardId: { communityId, userId: a.id, cardId: ca.id } }, data: { quantity: 2 } });
      await db.cardInventory.update({ where: { communityId_userId_cardId: { communityId, userId: b.id, cardId: cb.id } }, data: { quantity: 1 } });
      expect(await trade()).toMatchObject({ ok: false });
      expect(await qty(a.id, ca.id)).toBe(2);
      expect(await qty(b.id, cb.id)).toBe(1);
    });

    it("refuse une carte exclusive (cédée ou demandée)", async () => {
      const { a, b, ca, trade } = await setup("EPIC");
      const exclusive = await makeCard("EPIC", { metadata: { exclusive: true } });
      await give(b.id, exclusive.id, 3);
      expect(await trade({ requestedCardId: exclusive.id })).toMatchObject({ ok: false });
      await give(a.id, exclusive.id, 3);
      expect(await trade({ offeredCardId: exclusive.id, requestedCardId: (await db.card.findFirstOrThrow({ where: { id: { notIn: [exclusive.id, ca.id] }, rarity: "EPIC", metadata: { equals: {} } } })).id })).toMatchObject({ ok: false });
    });

    it("3 échanges par jour et par joueur, le 4e est refusé sans rien changer ; le lendemain c'est possible", async () => {
      const { a, b, ca, cb, trade } = await setup();
      const now = lastParisMidnightMs(Date.now()) + 10 * 3600_000;
      await db.cardInventory.updateMany({ data: { quantity: 10 } });
      for (let i = 0; i < TRADE_DAILY_CAP; i += 1) expect(await trade({ now })).toMatchObject({ ok: true });
      expect(await trade({ now })).toMatchObject({ ok: false });
      expect(await qty(a.id, ca.id)).toBe(10 - TRADE_DAILY_CAP);
      expect(await qty(b.id, cb.id)).toBe(10 - TRADE_DAILY_CAP);
      expect(await trade({ now: now + 24 * 3600 * 1000 })).toMatchObject({ ok: true });
    });

    it("le plafond suit le jour civil Paris : 3 échanges juste avant minuit Paris, le 4e juste après passe, un 4e le même jour Paris est refusé", async () => {
      const { a, b, ca, cb, trade } = await setup();
      await db.cardInventory.updateMany({ data: { quantity: 10 } });
      const midnight = lastParisMidnightMs(Date.now());
      const before = midnight - 20 * 60_000;
      const after = midnight + 20 * 60_000;
      for (let i = 0; i < TRADE_DAILY_CAP; i += 1) expect(await trade({ now: before })).toMatchObject({ ok: true });
      expect(await trade({ now: before + 60_000 })).toMatchObject({ ok: false });
      // Minuit Paris est passé (le jour UTC, lui, n'a pas changé) : nouveau jour, nouveaux créneaux.
      for (let i = 0; i < TRADE_DAILY_CAP; i += 1) expect(await trade({ now: after })).toMatchObject({ ok: true });
      expect(await trade({ now: after + 60_000 })).toMatchObject({ ok: false });
      expect(await qty(a.id, ca.id)).toBe(10 - 2 * TRADE_DAILY_CAP);
      expect(await qty(b.id, cb.id)).toBe(10 - 2 * TRADE_DAILY_CAP);
    });

    it("le plafond du partenaire compte aussi, et un refus ne consomme aucun créneau", async () => {
      const { a, b, ca, cb } = await setup();
      const now = lastParisMidnightMs(Date.now()) + 10 * 3600_000;
      await db.cardInventory.updateMany({ data: { quantity: 10 } });
      const others = [await makeUser(), await makeUser(), await makeUser()];
      for (const o of others) {
        await befriend(b.id, o.id);
        const oc = await makeCard("RARE");
        await give(o.id, oc.id, 3);
        await give(b.id, oc.id, 3);
        expect(await svc.executeCardTrade({ initiatorId: o.id, partnerId: b.id, communityId, offeredCardId: oc.id, requestedCardId: cb.id, now })).toMatchObject({ ok: true });
      }
      expect(await svc.executeCardTrade({ initiatorId: a.id, partnerId: b.id, communityId, offeredCardId: ca.id, requestedCardId: cb.id, now })).toMatchObject({ ok: false });
      const rowFor = (id: string) => db.rateLimitWindow.findFirst({ where: { key: `tcg-trade:${id}` } });
      expect(await rowFor(a.id)).toBeNull();
      expect((await rowFor(b.id))?.count).toBe(TRADE_DAILY_CAP);
    });

    it("double déclenchement simultané : un seul échange du doublon unique", async () => {
      const { a, b, ca, cb, trade } = await setup();
      const results = await Promise.all([1, 2, 3].map(() => trade()));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await qty(a.id, ca.id)).toBe(1);
      expect(await qty(b.id, cb.id)).toBe(1);
      expect(await qty(a.id, cb.id)).toBe(1);
      expect(await qty(b.id, ca.id)).toBe(1);
    });

    it("partenaire non membre : message dédié (pas celui de l'initiateur) ; initiateur non membre : message inchangé", async () => {
      const { a, b, trade } = await setup();
      await db.membership.update({ where: { communityId_userId: { communityId, userId: b.id } }, data: { status: "REMOVED" } });
      const partner = await trade();
      expect(partner).toEqual({ ok: false, error: "Ton ami n'est pas membre de cette communauté." });
      await db.membership.update({ where: { communityId_userId: { communityId, userId: b.id } }, data: { status: "ACTIVE" } });
      await db.membership.update({ where: { communityId_userId: { communityId, userId: a.id } }, data: { status: "REMOVED" } });
      expect(await trade()).toEqual({ ok: false, error: "Tu dois être membre actif de la communauté pour utiliser le jeu de cartes." });
    });

    it("refuse si un des deux n'est pas membre actif de la communauté", async () => {
      const { a, b, ca, cb, trade } = await setup();
      await db.membership.update({ where: { communityId_userId: { communityId, userId: b.id } }, data: { status: "REMOVED" } });
      expect(await trade()).toMatchObject({ ok: false });
      expect(await qty(a.id, ca.id)).toBe(2);
      expect(await qty(b.id, cb.id)).toBe(2);
    });
  });
});
