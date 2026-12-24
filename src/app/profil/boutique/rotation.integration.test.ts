import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { getNextShopWeek, getPreviousShopWeek, getShopWeek } from "@/lib/shop/rotation-week";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ auth: vi.fn(), database: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
// Tout accès à la base par le code testé passe par ce mandataire : un interrupteur éteint ne doit PAS y toucher.
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} };
  return { prisma: new Proxy(new Client({ datasourceUrl: TEST_DATABASE_URL }), {
    get(client, key) { mocks.database(key); return Reflect.get(client, key); },
  }) };
});

if (!TEST_DATABASE_URL) console.warn("[boutique de la semaine] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("boutique de la semaine : lecture et actions de l'écran (Postgres local)", () => {
  let db: PrismaClient;
  let actions: typeof import("./rotation-actions");
  let reads: typeof import("./rotation-reads");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    const { PrismaClient: Client } = await import("@prisma/client");
    db = new Client({ datasourceUrl: TEST_DATABASE_URL });
    actions = await import("./rotation-actions");
    reads = await import("./rotation-reads");
  });
  afterAll(async () => {
    await db?.$disconnect();
    await (await import("@/lib/prisma")).prisma.$disconnect?.();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "ShopOffer", "Membership", "Community", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "");
    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "");
    vi.stubEnv("SHOP_ROTATION_ENABLED", "true");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    userId = await makeUser();
    signIn(userId);
    vi.clearAllMocks();
  }, 30_000);
  afterEach(() => { vi.unstubAllEnvs(); });

  const discordIdOf = new Map<string, string>();
  const makeUser = async (communities: string[] = [communityId]) => {
    const user = await db.user.create({ data: { discordId: `boutique-${++serial}`, discordName: `Joueur ${serial}` } });
    discordIdOf.set(user.id, user.discordId!);
    for (const id of communities) await db.membership.create({ data: { communityId: id, userId: user.id, status: "ACTIVE" } });
    return user.id;
  };
  const signIn = (id: string) => mocks.auth.mockResolvedValue({ user: { discordId: discordIdOf.get(id), sessionCreatedAt: Date.now() } });
  const giveXp = (xpBalance: number, owner = userId) => db.communityMemberStats.upsert({
    where: { communityId_userId: { communityId, userId: owner } }, create: { communityId, userId: owner, xpBalance }, update: { xpBalance },
  });
  const balance = async (owner = userId) => (await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId: owner } } })).xpBalance;
  const giveCosmetic = async (itemId: string, owner = userId, cid = communityId) => {
    await db.communityMemberStats.createMany({ data: [{ communityId: cid, userId: owner }], skipDuplicates: true });
    return db.communityMemberCosmetic.create({ data: { communityId: cid, userId: owner, itemId } });
  };
  /** Semaine saisie d'avance : une semaine qui a au moins une ligne est figée, le tirage n'intervient pas. */
  const publish = (itemId: string, priceXp: number, options: { kind?: string; weekKey?: string; position?: number } = {}) => db.shopOffer.create({
    data: { weekKey: options.weekKey ?? getShopWeek(new Date()).weekKey, kind: options.kind ?? "COSMETIC", itemId, priceXp, position: options.position ?? 0 },
  });
  const screen = async () => {
    const result = await reads.getWeeklyShopScreen();
    if (result.state !== "ok") throw new Error(`état inattendu : ${result.state}`);
    return result;
  };
  const customization = (owner = userId) => db.profileCustomization.findUnique({ where: { communityId_userId: { communityId, userId: owner } } });

  const CALLS = {
    getWeeklyShopScreen: () => reads.getWeeklyShopScreen(),
    buyShopOfferAction: () => actions.buyShopOfferAction({ offerId: "offre", alreadyPurchased: 0 }),
    equipShopCosmeticAction: () => actions.equipShopCosmeticAction({ itemId: "name-aurora" }),
    unequipShopCosmeticAction: () => actions.unequipShopCosmeticAction({ itemId: "name-aurora" }),
  };
  type Call = () => Promise<{ state: string } | { ok: boolean }>;
  const refusal = (name: string, reason: string) => (name.endsWith("Action") ? { ok: false, reason, error: expect.any(String) } : { state: reason });

  describe("accès", () => {
    it("toutes les fonctions exportées sont couvertes", () => {
      expect(Object.keys({ ...actions, ...reads }).sort()).toEqual(Object.keys(CALLS).sort());
    });

    it.each(Object.entries<Call>(CALLS))("%s : interrupteur éteint, ni session ni base touchées", async (name, call) => {
      vi.stubEnv("SHOP_ROTATION_ENABLED", "");
      expect(await call()).toEqual(refusal(name, "disabled"));
      expect(mocks.auth).not.toHaveBeenCalled();
      expect(mocks.database).not.toHaveBeenCalled();
      expect(mocks.revalidate).not.toHaveBeenCalled();
    });

    it.each(Object.entries<Call>(CALLS))("%s : non connecté, puis non-membre, sans écriture", async (name, call) => {
      mocks.auth.mockResolvedValue(null);
      expect(await call()).toEqual(refusal(name, "signed_out"));
      signIn(await makeUser([]));
      expect(await call()).toEqual(refusal(name, "not_member"));
      expect(await db.shopOffer.count()).toBe(0);
      expect(mocks.revalidate).not.toHaveBeenCalled();
    });

    it.each([
      ["buyShopOfferAction", { offerId: "", alreadyPurchased: 0 }], ["buyShopOfferAction", { offerId: "offre" }], ["buyShopOfferAction", { offerId: "offre", alreadyPurchased: -1 }], ["buyShopOfferAction", { offerId: "offre", alreadyPurchased: "1" }], ["buyShopOfferAction", { offerId: { not: "x" } }], ["buyShopOfferAction", { offerId: "a b" }], ["buyShopOfferAction", null],
      ["equipShopCosmeticAction", {}], ["equipShopCosmeticAction", { itemId: 1 }], ["unequipShopCosmeticAction", { itemId: "x".repeat(65) }], ["unequipShopCosmeticAction", undefined],
    ] as const)("%s refuse %j", async (name, input) => {
      expect(await (actions[name] as (value: unknown) => Promise<unknown>)(input)).toMatchObject({ ok: false, reason: "invalid" });
    });

    it("limite de débit : 10 achats par minute, puis refus sans débit", async () => {
      await giveXp(1_000);
      const offer = await publish("name-aurora", 450);
      for (let i = 0; i < 10; i += 1) expect(await actions.buyShopOfferAction({ offerId: "inconnue", alreadyPurchased: 0 })).toMatchObject({ reason: "refused" });
      expect(await actions.buyShopOfferAction({ offerId: offer.id, alreadyPurchased: 0 })).toMatchObject({ ok: false, reason: "rate_limited" });
      expect(await balance()).toBe(1_000);
    }, 30_000);
  });

  describe("lecture", () => {
    it("semaine automatique : offres complètes, compte à rebours, aperçu de la suivante, résultat sérialisable", async () => {
      const cards = await Promise.all(["a", "b"].map((code) => db.card.create({ data: { code, name: `Légende ${code}`, rarity: "LEGENDARY", setCode: "jeu", metadata: { noteInterne: "jamais-publique" } } })));
      const week = getShopWeek(new Date());
      const shop = await screen();
      expect(shop.current).toMatchObject({ weekKey: week.weekKey, endsAt: week.endsAt.toISOString() });
      expect(shop.current.msRemaining).toBeGreaterThan(0);
      expect(shop.next).toMatchObject({ weekKey: getNextShopWeek(new Date()).weekKey, startsAt: week.endsAt.toISOString(), notice: expect.stringContaining("peuvent encore changer") });
      expect(shop).toMatchObject({ xpBalance: 0, inventory: [], equipped: [] });
      for (const offers of [shop.current.offers, shop.next.offers]) {
        expect(offers.map((offer) => offer.kind)).toEqual([...Array(5).fill("COSMETIC"), "BOOSTER", "WEEKLY_CARD"]);
        for (const offer of offers) {
          expect(offer.name).not.toBe("");
          expect(offer.priceXp).toBeGreaterThan(0);
          expect(offer.cosmetic?.cosmeticKind).not.toBe("BANNER_FX");
        }
        const card = offers.at(-1)!;
        expect(card).toMatchObject({ rarity: "LEGENDARY", card: { cardId: card.itemId, name: card.name } });
        expect(cards.map(({ id }) => id)).toContain(card.itemId);
      }
      expect(shop.next.offers.some((offer) => "id" in offer)).toBe(false);
      expect(shop.current.offers[0]).toMatchObject({ id: expect.any(String), rarity: null, owned: false, purchased: 0, limit: 1, affordable: false, buyBlocker: { code: "insufficient_xp" } });
      expect(JSON.parse(JSON.stringify(shop))).toEqual(shop);
      expect(JSON.stringify(shop)).not.toContain("jamais-publique");
    });

    it("aperçu jamais écrit ; seule la semaine courante est publiée, une fois ; rien d'autre n'est créé", async () => {
      const first = await screen();
      const rows = await db.shopOffer.findMany({ orderBy: { id: "asc" } });
      expect(new Set(rows.map((row) => row.weekKey))).toEqual(new Set([first.current.weekKey]));
      const second = await screen();
      expect(second.current.offers).toEqual(first.current.offers);
      expect(second.next).toEqual(first.next);
      expect(await db.shopOffer.findMany({ orderBy: { id: "asc" } })).toEqual(rows);
      for (const count of [db.communityMemberStats.count(), db.shopPurchase.count(), db.communityMemberCosmetic.count(), db.profileCustomization.count(), db.xpEvent.count()]) expect(await count).toBe(0);
    });

    it("motifs de refus : possédé, solde insuffisant, achetable", async () => {
      await giveXp(450);
      await giveCosmetic("name-sunset");
      await publish("name-aurora", 450, { position: 0 });
      await publish("name-sunset", 450, { position: 1 });
      await publish("card-midnight", 500, { position: 2 });
      const { offers } = (await screen()).current;
      expect(offers.map(({ owned, affordable, buyBlocker }) => ({ owned, affordable, code: buyBlocker?.code ?? null }))).toEqual([
        { owned: false, affordable: true, code: null },
        { owned: true, affordable: true, code: "already_owned" },
        { owned: false, affordable: false, code: "insufficient_xp" },
      ]);
      expect(offers[2].buyBlocker?.message).toBe("Il te manque 50 XP.");
    });

    it("TCG éteint : ni booster ni carte ; personnalisation éteinte : articles historiques seulement, le reste non équipable", async () => {
      await db.card.create({ data: { code: "a", name: "Légende", rarity: "LEGENDARY" } });
      await giveCosmetic("name-aurora");
      await giveCosmetic("color-mint");
      await screen();
      vi.stubEnv("TCG_ENABLED", "");
      vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "");
      const shop = await screen();
      for (const offer of [...shop.current.offers, ...shop.next.offers]) {
        expect(offer.kind).toBe("COSMETIC");
        expect(["TITLE", "FRAME", "COLOR"]).toContain(offer.cosmetic?.cosmeticKind);
      }
      expect(Object.fromEntries(shop.inventory.map((item) => [item.itemId, item.canEquip]))).toEqual({ "name-aurora": false, "color-mint": true });
      expect(await actions.equipShopCosmeticAction({ itemId: "name-aurora" })).toMatchObject({ ok: false, reason: "refused" });
    });

    it("ne montre ni l'achat, ni l'inventaire, ni l'équipement d'un autre membre ou d'une autre communauté", async () => {
      const other = await makeUser();
      const offer = await publish("name-aurora", 450);
      await giveXp(1_000, other);
      signIn(other);
      expect(await actions.buyShopOfferAction({ offerId: offer.id, alreadyPurchased: 0 })).toEqual({ ok: true });
      expect(await actions.equipShopCosmeticAction({ itemId: "name-aurora" })).toEqual({ ok: true });
      await giveCosmetic("color-mint", userId, otherCommunityId);
      signIn(userId);
      const shop = await screen();
      expect(shop).toMatchObject({ xpBalance: 0, inventory: [], equipped: [] });
      expect(shop.current.offers[0]).toMatchObject({ owned: false, purchased: 0 });
    });
  });

  describe("achat", () => {
    it("débite le prix de la base, ignore tout champ ajouté par le client et rafraîchit les pages", async () => {
      const victim = await makeUser();
      await giveXp(1_000);
      await giveXp(1_000, victim);
      const offer = await publish("name-aurora", 450);
      const forged = { offerId: offer.id, alreadyPurchased: 0, userId: victim, communityId: otherCommunityId, priceXp: 1 };
      expect(await actions.buyShopOfferAction(forged)).toEqual({ ok: true });
      expect([await balance(), await balance(victim)]).toEqual([550, 1_000]);
      expect(await db.shopPurchase.findMany()).toMatchObject([{ communityId, userId, itemId: "name-aurora", priceXp: 450 }]);
      expect(mocks.revalidate.mock.calls).toEqual([["/"], ["/profil"], ["/profil/boutique"], ["/profil/personnalisation"]]);
      const shop = await screen();
      expect(shop.current.offers[0]).toMatchObject({ owned: true, purchased: 1, buyBlocker: { code: "purchased_this_week" } });
      expect(shop.inventory).toMatchObject([{ itemId: "name-aurora", source: "ROTATION_PURCHASE", equipped: false, canEquip: true, acquiredAt: expect.any(String) }]);
    });

    it("double clic simultané : un seul débit, un seul achat", async () => {
      await giveXp(1_000);
      await db.card.create({ data: { code: "carte", name: "Carte", rarity: "COMMON" } });
      const offer = await publish("tcg-booster", 150, { kind: "BOOSTER" });
      const results = await Promise.all([1, 2, 3].map(() => actions.buyShopOfferAction({ offerId: offer.id, alreadyPurchased: 0 })));
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      for (const result of results) if (!result.ok) expect(result).toMatchObject({ reason: "refused", error: expect.stringContaining("aucun XP n'a été débité") });
      expect(await balance()).toBe(850);
      expect([await db.shopPurchase.count(), await db.xpEvent.count()]).toEqual([1, 1]);
      expect((await db.boosterBalance.findFirstOrThrow()).count).toBe(1);
    });

    it("booster sans aucune carte tirable : achat fermé à l'écran comme au serveur, rien n'est débité", async () => {
      await giveXp(1_000);
      const offer = await publish("tcg-booster", 150, { kind: "BOOSTER" });
      expect((await screen()).current.offers[0].buyBlocker).toEqual({ code: "no_cards", message: "Les cartes arrivent bientôt." });
      expect(await actions.buyShopOfferAction({ offerId: offer.id, alreadyPurchased: 0 })).toMatchObject({ ok: false, reason: "refused", error: "Les cartes arrivent bientôt : aucun XP n'a été débité." });
      expect(await balance()).toBe(1_000);
    });

    it("booster : 3 par semaine, un par nombre affiché, puis limite sans débit", async () => {
      await giveXp(1_000);
      await db.card.create({ data: { code: "carte", name: "Carte", rarity: "COMMON" } });
      const offer = await publish("tcg-booster", 150, { kind: "BOOSTER" });
      for (const bought of [0, 1, 2]) {
        expect((await screen()).current.offers[0]).toMatchObject({ purchased: bought, limit: 3, buyBlocker: null });
        const calls = [1, 2].map(() => actions.buyShopOfferAction({ offerId: offer.id, alreadyPurchased: bought }));
        expect((await Promise.all(calls)).filter((result) => result.ok)).toHaveLength(1);
      }
      expect((await screen()).current.offers[0]).toMatchObject({ purchased: 3, buyBlocker: { code: "purchased_this_week", message: "Limite atteinte : 3 par semaine." } });
      expect(await actions.buyShopOfferAction({ offerId: offer.id, alreadyPurchased: 3 })).toMatchObject({ ok: false, error: expect.stringContaining("limite de la semaine") });
      expect(await balance()).toBe(550);
      expect((await db.boosterBalance.findFirstOrThrow()).count).toBe(3);
    });

    it("offre inconnue, d'une autre semaine, au-dessus du solde ou masquée : refus en français, rien d'écrit", async () => {
      await giveXp(100);
      const now = new Date();
      const buy = async (offerId: string) => {
        const result = await actions.buyShopOfferAction({ offerId, alreadyPurchased: 0 });
        return result.ok ? "ok" : `${result.reason} ${result.error}`;
      };
      const past = await publish("name-aurora", 50, { weekKey: getPreviousShopWeek(now).weekKey });
      const next = await publish("name-aurora", 50, { weekKey: getNextShopWeek(now).weekKey });
      const dear = await publish("name-aurora", 450);
      const banner = await publish("banner-aurora", 50, { position: 1 });
      const booster = await publish("tcg-booster", 50, { kind: "BOOSTER", position: 2 });
      vi.stubEnv("TCG_ENABLED", "");
      expect(await buy("inconnue")).toMatch(/^refused .*n'existe pas/);
      expect(await buy(past.id)).toMatch(/^refused .*changé de semaine/);
      expect(await buy(next.id)).toMatch(/^refused .*changé de semaine/);
      expect(await buy(dear.id)).toMatch(/^refused .*pas assez d'XP/);
      expect(await buy(banner.id)).toMatch(/^refused .*plus en vente/);
      expect(await buy(booster.id)).toMatch(/^refused .*pas disponible/);
      expect(await balance()).toBe(100);
      expect([await db.shopPurchase.count(), await db.xpEvent.count(), await db.communityMemberCosmetic.count()]).toEqual([0, 0, 0]);
    });
  });

  describe("équiper et retirer", () => {
    it("équipe, remplace dans le même type et marque l'inventaire", async () => {
      for (const itemId of ["name-aurora", "name-sunset", "color-mint"]) await giveCosmetic(itemId);
      for (const itemId of ["name-aurora", "name-sunset", "color-mint"]) expect(await actions.equipShopCosmeticAction({ itemId })).toEqual({ ok: true });
      expect(mocks.revalidate).toHaveBeenCalledWith("/potes", "layout");
      const shop = await screen();
      expect(shop.equipped).toMatchObject([{ itemId: "name-sunset", typeLabel: "Couleur du pseudo" }, { itemId: "color-mint", value: "#34d399" }]);
      expect(Object.fromEntries(shop.inventory.map((item) => [item.itemId, item.equipped]))).toEqual({ "name-aurora": false, "name-sunset": true, "color-mint": true });
    });

    it("article non possédé (même s'il l'est par un autre) ou inconnu : refus sans écriture", async () => {
      await giveCosmetic("name-aurora", await makeUser());
      expect(await actions.equipShopCosmeticAction({ itemId: "name-aurora" })).toMatchObject({ ok: false, reason: "refused", error: "Tu dois posséder cet article pour l'équiper." });
      for (const itemId of ["inconnu", "tcg-booster"]) {
        expect(await actions.equipShopCosmeticAction({ itemId })).toMatchObject({ ok: false, reason: "refused" });
        expect(await actions.unequipShopCosmeticAction({ itemId })).toMatchObject({ ok: false, reason: "refused" });
      }
      expect(await customization()).toBeNull();
    });

    it("retire l'article demandé, sans toucher aux autres types ni à un autre article du même type ; rejouable", async () => {
      for (const itemId of ["name-aurora", "name-sunset", "color-mint", "color-ice"]) await giveCosmetic(itemId);
      await actions.equipShopCosmeticAction({ itemId: "name-aurora" });
      await actions.equipShopCosmeticAction({ itemId: "color-mint" });
      // Écran périmé : l'article à retirer n'est plus celui qui est équipé.
      expect(await actions.unequipShopCosmeticAction({ itemId: "name-sunset" })).toEqual({ ok: true });
      expect(await actions.unequipShopCosmeticAction({ itemId: "color-ice" })).toEqual({ ok: true });
      expect((await screen()).equipped.map((item) => item.itemId)).toEqual(["name-aurora", "color-mint"]);
      for (let i = 0; i < 2; i += 1) expect(await actions.unequipShopCosmeticAction({ itemId: "name-aurora" })).toEqual({ ok: true });
      expect((await screen()).equipped.map((item) => item.itemId)).toEqual(["color-mint"]);
      expect(await actions.unequipShopCosmeticAction({ itemId: "color-mint" })).toEqual({ ok: true });
      const shop = await screen();
      expect(shop.equipped).toEqual([]);
      expect(shop.inventory).toHaveLength(4);
    });
  });
});
