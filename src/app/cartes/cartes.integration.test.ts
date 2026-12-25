import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardRarity, PrismaClient } from "@prisma/client";
import { XP_BOOST_DAILY_CAP } from "@/lib/tcg/config";
import { BOOSTER_DAILY_PURCHASE_CAP, BOOSTER_SIZE, BOOSTER_XP_PRICE, boosterDayKey } from "@/lib/tcg/booster-rules";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ auth: vi.fn(), database: vi.fn(), revalidate: vi.fn(), after: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<object>()), after: mocks.after }));
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
// Tout accès à la base par le code testé passe par ce mandataire : un interrupteur éteint ne doit PAS y toucher.
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} };
  return { prisma: new Proxy(new Client({ datasourceUrl: TEST_DATABASE_URL }), {
    get(client, key) { mocks.database(key); return Reflect.get(client, key); },
  }) };
});

if (!TEST_DATABASE_URL) console.warn("[cartes] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("cartes : actions et lectures des écrans (Postgres local)", () => {
  let db: PrismaClient;
  let actions: typeof import("./actions");
  let trades: typeof import("./echanges/actions");
  let reads: typeof import("./reads");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    const { PrismaClient: Client } = await import("@prisma/client");
    db = new Client({ datasourceUrl: TEST_DATABASE_URL });
    actions = await import("./actions");
    trades = await import("./echanges/actions");
    reads = await import("./reads");
  });
  afterAll(async () => {
    await db?.$disconnect();
    await (await import("@/lib/prisma")).prisma.$disconnect?.();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("TCG_USAGES_ENABLED", "true");
    vi.stubEnv("MISSIONS_ENABLED", "");
    for (const name of ["CARD_TRADES_ENABLED", "CARD_EXTRAS_ENABLED", "CARD_PITY_ENABLED"]) vi.stubEnv(name, "true");
    vi.stubEnv("POTES_FRIENDS_ENABLED", "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    userId = await makeUser();
    signIn(userId);
    vi.clearAllMocks();
  }, 30_000);
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

  const discordIdOf = new Map<string, string>();
  const makeUser = async (communities: string[] = [communityId]) => {
    const user = await db.user.create({ data: { discordId: `ecran-${++serial}`, discordName: `Joueur ${serial}` } });
    discordIdOf.set(user.id, user.discordId!);
    for (const id of communities) await db.membership.create({ data: { communityId: id, userId: user.id, status: "ACTIVE" } });
    return user.id;
  };
  const signIn = (id: string) => mocks.auth.mockResolvedValue({ user: { discordId: discordIdOf.get(id), sessionCreatedAt: Date.now() } });
  const signOut = () => mocks.auth.mockResolvedValue(null);

  /** Carte dont chaque champ est reconnaissable dans une réponse sérialisée. */
  const makeCard = (rarity: CardRarity, options: { setCode?: string; active?: boolean; exclusive?: boolean } = {}) => {
    const n = ++serial;
    const setCode = options.setCode ?? "jeu-a";
    return db.card.create({ data: {
      code: `code-${n}x`, name: `Nom-${n}x`, rarity, setCode, active: options.active ?? true,
      metadata: {
        number: 100_000 + n, game: `Jeu ${setCode}`, image: `/cartes/${setCode}/image-${n}x.webp`, imageAlt: `Alt-${n}x`, quote: `Citation-${n}x`,
        noteInterne: "jamais-publique", ...(options.exclusive ? { exclusive: true } : {}),
      },
    } });
  };
  const give = (cardId: string, quantity: number, owner = userId, cid = communityId) =>
    db.cardInventory.create({ data: { communityId: cid, userId: owner, cardId, quantity } });
  const giveBoosters = (count: number, cid = communityId) => db.boosterBalance.create({ data: { communityId: cid, userId, count } });
  const giveXp = (xpBalance: number) => db.communityMemberStats.upsert({
    where: { communityId_userId: { communityId, userId } }, create: { communityId, userId, xpBalance }, update: { xpBalance },
  });
  const giveFragments = (rarity: CardRarity, amount: number) => db.fragmentBalance.create({ data: { communityId, userId, rarity, amount } });
  const quantityOf = async (cardId: string) =>
    (await db.cardInventory.findUnique({ where: { communityId_userId_cardId: { communityId, userId, cardId } } }))?.quantity ?? 0;

  /** Lecture attendue à l'état `ok`. */
  const ok = <T extends { state: string }>(screen: T): Extract<T, { state: "ok" }> => {
    expect(screen.state).toBe("ok");
    return screen as Extract<T, { state: "ok" }>;
  };

  const TCG_CALLS = {
    getBoosterScreen: () => reads.getBoosterScreen(),
    getWorkshopScreen: () => reads.getWorkshopScreen(),
    buyBoosterAction: () => actions.buyBoosterAction(),
    openBoosterAction: () => actions.openBoosterAction(),
    recycleCardAction: () => actions.recycleCardAction({ cardId: "carte", count: 1 }),
    craftCardAction: () => actions.craftCardAction({ gameKey: "jeu-a", rarity: "COMMON" }),
  };
  const USAGE_CALLS = {
    getAlbumGamesScreen: () => reads.getAlbumGamesScreen(),
    getAlbumGameScreen: () => reads.getAlbumGameScreen("jeu-a"),
    getAlbumRewardsScreen: () => reads.getAlbumRewardsScreen(),
    getMyProfileCardsScreen: () => reads.getMyProfileCardsScreen(),
    getMemberProfileCards: () => reads.getMemberProfileCards("membre"),
    getXpBoostScreen: () => reads.getXpBoostScreen(),
    setAvatarCardAction: () => actions.setAvatarCardAction({ cardId: "carte" }),
    clearAvatarCardAction: () => actions.clearAvatarCardAction(),
    setShowcaseAction: () => actions.setShowcaseAction({ cardIds: [] }),
    activateXpBoostAction: () => actions.activateXpBoostAction({ cardId: "carte" }),
  };
  const TRADE_CALLS = {
    getTradeScreen: () => reads.getTradeScreen(),
    proposeTradeAction: () => trades.proposeTradeAction({ friendId: "membre", gameKey: "jeu-a", rarity: "COMMON", offeredCardId: "carte" }),
    acceptTradeAction: () => trades.acceptTradeAction({ tradeId: "offre" }),
    closeTradeAction: () => trades.closeTradeAction({ tradeId: "offre" }),
    reportTradeAction: () => trades.reportTradeAction({ tradeId: "offre", reason: "OTHER", note: "" }),
    blockPlayerAction: () => trades.blockPlayerAction({ playerId: "membre" }),
    unblockPlayerAction: () => trades.unblockPlayerAction({ playerId: "membre" }),
  };
  const EXTRA_CALLS = { getReleaseScreen: () => reads.getReleaseScreen(), getPityScreen: () => reads.getPityScreen() };
  const ALL_CALLS = { ...EXTRA_CALLS, ...TCG_CALLS, ...USAGE_CALLS, ...TRADE_CALLS };
  type Call = () => Promise<{ state: string } | { ok: boolean }>;
  const refusal = (name: string, reason: string) => (name.endsWith("Action") ? { ok: false, reason, error: expect.any(String) } : { state: reason });

  it("toutes les actions et lectures exportées sont couvertes par les tests d'accès", () => {
    expect(Object.keys({ ...actions, ...trades, ...reads }).sort()).toEqual(Object.keys(ALL_CALLS).sort());
  });

  describe("accès", () => {
    it.each(Object.entries<Call>(ALL_CALLS))("%s : TCG_ENABLED éteint, ni session ni base touchées", async (name, call) => {
      vi.stubEnv("TCG_ENABLED", "");
      expect(await call()).toEqual(refusal(name, "disabled"));
      expect(mocks.auth).not.toHaveBeenCalled();
      expect(mocks.database).not.toHaveBeenCalled();
    });

    it.each(Object.entries<Call>(USAGE_CALLS))("%s : TCG_USAGES_ENABLED éteint, ni session ni base touchées", async (name, call) => {
      vi.stubEnv("TCG_USAGES_ENABLED", "");
      expect(await call()).toEqual(refusal(name, "disabled"));
      expect(mocks.auth).not.toHaveBeenCalled();
      expect(mocks.database).not.toHaveBeenCalled();
    });

    it.each(Object.entries<Call>(TRADE_CALLS))("%s : CARD_TRADES_ENABLED éteint, ni session ni base touchées", async (name, call) => {
      vi.stubEnv("CARD_TRADES_ENABLED", "");
      expect(await call()).toEqual(refusal(name, "disabled"));
      expect(mocks.auth).not.toHaveBeenCalled();
      expect(mocks.database).not.toHaveBeenCalled();
    });

    it.each(Object.entries<Call>(EXTRA_CALLS))("%s : son interrupteur éteint, ni session ni base touchées", async (name, call) => {
      vi.stubEnv(name === "getPityScreen" ? "CARD_PITY_ENABLED" : "CARD_EXTRAS_ENABLED", "");
      expect(await call()).toEqual({ state: "disabled" });
      expect(mocks.auth).not.toHaveBeenCalled();
      expect(mocks.database).not.toHaveBeenCalled();
    });

    it("TCG_USAGES_ENABLED éteint : les boosters restent ouverts", async () => {
      vi.stubEnv("TCG_USAGES_ENABLED", "");
      ok(await reads.getBoosterScreen());
      ok(await reads.getWorkshopScreen());
    });

    it.each(Object.entries<Call>(ALL_CALLS))("%s : non connecté", async (name, call) => {
      signOut();
      expect(await call()).toEqual(refusal(name, "signed_out"));
    });

    it.each(Object.entries<Call>(ALL_CALLS))("%s : non-membre, distinct de non connecté", async (name, call) => {
      signIn(await makeUser([]));
      expect(await call()).toEqual(refusal(name, "not_member"));
    });

    it("session coupée par une reconnexion forcée : non connecté", async () => {
      await db.user.update({ where: { id: userId }, data: { forceReloginAt: new Date(Date.now() + 60_000) } });
      expect(await reads.getBoosterScreen()).toEqual({ state: "signed_out" });
    });

    it("une lecture n'écrit rien (ni statistiques, ni série, ni registre)", async () => {
      for (const read of Object.values(reads)) ok(await (read as (arg: string) => Promise<{ state: string }>)("jeu-a"));
      expect(await db.communityMemberStats.count()).toBe(0);
      expect(await db.boosterLedger.count()).toBe(0);
      expect(await db.boosterOpening.count()).toBe(0);
      expect(await db.profileCustomization.count()).toBe(0);
    });
  });

  describe("compléments", () => {
    const open = (minutesAgo: number, rarities: CardRarity[], owner = userId, cid = communityId) => db.boosterOpening.create({
      data: { communityId: cid, userId: owner, createdAt: new Date(Date.now() - minutesAgo * 60_000), cards: rarities.map((rarity) => ({ cardId: "c", code: "c", rarity })) },
    });

    it.each(["LEGENDARY", "MYTHIC", "SUMMIT"] as const)("garantie : compte les boosters depuis la dernière %s, par joueur et par serveur", async (top) => {
      expect(ok(await reads.getPityScreen()).since).toBe(0);
      await open(50, ["COMMON"]);
      await open(40, ["EPIC", "RARE"]);
      expect(ok(await reads.getPityScreen()).since).toBe(2);
      await open(30, ["COMMON", top]);
      expect(ok(await reads.getPityScreen()).since).toBe(0);
      await open(20, ["COMMON"]);
      await open(10, ["LEGENDARY"], await makeUser());
      await open(10, ["LEGENDARY"], userId, otherCommunityId);
      expect(ok(await reads.getPityScreen()).since).toBe(1);
    });

    it("garantie allumée, repère dépassé : le tirage reste le même, sans Légendaire forcée", async () => {
      await makeCard("COMMON");
      await makeCard("LEGENDARY");
      await giveBoosters(1);
      for (let i = 0; i < 40; i += 1) await open(100 - i, ["COMMON"]);
      const { openBooster } = await import("@/lib/tcg/booster-service");
      const result = await openBooster(userId, communityId, () => 0);
      expect(result.ok && result.cards.map((card) => card.rarity)).toEqual(Array(BOOSTER_SIZE).fill("COMMON"));
      expect(ok(await reads.getPityScreen()).since).toBe(41);
    });

    it("calendrier : un jeu qui a des cartes n'est plus annoncé", async () => {
      const titles = async () => ok(await reads.getReleaseScreen()).releases.map((release) => release.title);
      expect(await titles()).toContain("Valheim");
      await db.card.create({ data: { code: "valheim-1", name: "Secret", rarity: "COMMON", setCode: "valheim", metadata: { game: "Valheim" } } });
      expect(await titles()).not.toContain("Valheim");
    });
  });

  describe("entrées et débit", () => {
    it.each([
      ["recycleCardAction", { cardId: "" }], ["recycleCardAction", { cardId: "ok", count: 0 }], ["recycleCardAction", { cardId: "ok", count: 1.5 }],
      ["recycleCardAction", null], ["craftCardAction", { gameKey: "a\u0000b", rarity: "COMMON" }], ["craftCardAction", { gameKey: { not: "x" }, rarity: "COMMON" }],
      ["craftCardAction", { gameKey: "jeu-a", rarity: "INCONNUE" }], ["craftCardAction", { gameKey: "jeu-a" }], ["craftCardAction", { cardId: "carte" }],
      ["setAvatarCardAction", {}], ["setShowcaseAction", { cardIds: "abc" }], ["setShowcaseAction", { cardIds: [1] }], ["activateXpBoostAction", undefined],
    ] as const)("%s refuse %j", async (name, input) => {
      const action = actions[name] as (value: unknown) => Promise<unknown>;
      expect(await action(input)).toMatchObject({ ok: false, reason: "invalid" });
    });

    it.each([
      ["proposeTradeAction", { friendId: "ami", gameKey: "jeu-a", rarity: "INCONNUE", offeredCardId: "carte" }], ["proposeTradeAction", { friendId: ["ami"], gameKey: "jeu-a", rarity: "RARE", offeredCardId: "carte" }],
      ["acceptTradeAction", { tradeId: { not: "x" } }], ["closeTradeAction", undefined], ["reportTradeAction", { tradeId: "offre", reason: "AUTRE", note: "" }],
      ["reportTradeAction", { tradeId: "offre", reason: "OTHER", note: "x".repeat(301) }], ["blockPlayerAction", { playerId: "" }],
    ] as const)("%s refuse %j", async (name, input) => {
      expect(await (trades[name] as (value: unknown) => Promise<unknown>)(input)).toMatchObject({ ok: false, reason: "invalid" });
    });

    it("clé de jeu invalide : jeu inconnu, pas d'erreur", async () => {
      for (const key of ["", "a\u0000b", "x".repeat(81), "inconnu"]) expect(await reads.getAlbumGameScreen(key)).toEqual({ state: "ok", game: null, cards: [], cardsAvailable: false });
    });

    it("limite de débit : 20 ouvertures par minute, puis refus sans écriture", async () => {
      for (let i = 0; i < 20; i += 1) expect(await actions.openBoosterAction()).toMatchObject({ reason: "refused" });
      await makeCard("COMMON");
      await giveBoosters(1);
      expect(await actions.openBoosterAction()).toMatchObject({ ok: false, reason: "rate_limited" });
      expect((await db.boosterBalance.findFirstOrThrow()).count).toBe(1);
    }, 30_000);
  });

  describe("boosters", () => {
    it("joueur sans rien : état « ok » avec des zéros et les raisons", async () => {
      await makeCard("COMMON");
      const screen = ok(await reads.getBoosterScreen());
      expect(screen).toMatchObject({
        boosters: 0, xpBalance: 0, price: BOOSTER_XP_PRICE, purchasedToday: 0, purchasesLeftToday: BOOSTER_DAILY_PURCHASE_CAP,
        freeBoosterToday: "not_yet", buyBlocker: { code: "insufficient_xp" }, openBlocker: { code: "no_booster" },
      });
      expect(screen.resetsAt.getTime()).toBeGreaterThan(Date.now());
      expect(screen.odds.reduce((sum, row) => sum + row.perMille, 0)).toBe(1000);
      expect(screen.odds.at(-1)).toEqual({ rarity: "SUMMIT", perMille: 1, percent: 0.1 });
    });

    it("booster gratuit : obtenu seulement pour le jour courant", async () => {
      const ledger = (sourceId: string) => db.boosterLedger.create({ data: { communityId, userId, source: "DAILY_PLAY", sourceId, dayKey: sourceId } });
      await ledger(boosterDayKey(new Date(Date.now() - 3 * 86_400_000)));
      expect(ok(await reads.getBoosterScreen()).freeBoosterToday).toBe("not_yet");
      await ledger(boosterDayKey(new Date()));
      expect(ok(await reads.getBoosterScreen()).freeBoosterToday).toBe("obtained");
    });

    it("achète jusqu'au plafond du jour, débite le solde et revalide", async () => {
      await giveXp(BOOSTER_XP_PRICE * 10);
      expect(await actions.buyBoosterAction()).toMatchObject({ ok: false, reason: "refused", error: "Les cartes arrivent bientôt." });
      expect(mocks.revalidate.mock.calls).toEqual([["/cartes"]]); // page périmée : son bouton se grise
      mocks.revalidate.mockClear();
      await makeCard("COMMON");
      const before = ok(await reads.getBoosterScreen());
      expect(before.buyBlocker).toBeNull();
      for (let i = 1; i <= BOOSTER_DAILY_PURCHASE_CAP; i += 1) expect(await actions.buyBoosterAction()).toMatchObject({ ok: true, boosters: i });
      expect(mocks.revalidate.mock.calls.slice(0, 3)).toEqual([["/"], ["/profil"], ["/profil/boutique"]]);
      expect(mocks.revalidate).toHaveBeenCalledWith("/cartes");
      expect(await actions.buyBoosterAction()).toMatchObject({ ok: false, reason: "refused", error: expect.stringContaining("Limite atteinte") });
      const after = ok(await reads.getBoosterScreen());
      expect(after).toMatchObject({ boosters: BOOSTER_DAILY_PURCHASE_CAP, purchasesLeftToday: 0, buyBlocker: { code: "daily_cap" } });
      expect(before.xpBalance - after.xpBalance).toBe(BOOSTER_XP_PRICE * BOOSTER_DAILY_PURCHASE_CAP);
    });

    it("aucune carte tirable (toutes exclusives ou retirées) : raison dédiée, booster conservé", async () => {
      await makeCard("EPIC", { exclusive: true });
      await makeCard("COMMON", { active: false });
      await giveBoosters(1);
      expect(ok(await reads.getBoosterScreen()).openBlocker).toMatchObject({ code: "no_cards" });
      expect(await actions.openBoosterAction()).toMatchObject({ ok: false, reason: "refused" });
      expect(mocks.revalidate).not.toHaveBeenCalled();
      await makeCard("COMMON");
      expect(ok(await reads.getBoosterScreen())).toMatchObject({ boosters: 1, openBlocker: null });
    });

    it("ouverture : tout pour afficher chaque carte, sans le JSON brut", async () => {
      const card = await makeCard("COMMON");
      await giveBoosters(1);
      const result = await actions.openBoosterAction();
      if (!result.ok) throw new Error(result.error);
      expect(result.boostersLeft).toBe(0);
      expect(mocks.revalidate).toHaveBeenCalledWith("/missions");
      expect(result.cards).toHaveLength(BOOSTER_SIZE);
      const face = card.metadata as Record<string, unknown>;
      expect(result.cards[0]).toEqual({
        cardId: card.id, code: card.code, name: card.name, rarity: "COMMON", setCode: "jeu-a", image: face.image, imageAlt: face.imageAlt,
        quote: face.quote, number: face.number, game: "Jeu jeu-a", exclusive: false, isNew: true,
      });
      expect(result.cards.slice(1).every((drawn) => !drawn.isNew)).toBe(true);
      expect(await quantityOf(card.id)).toBe(BOOSTER_SIZE);
    });

    it("carte Mythique : une seule annonce mise en file, sans mention ni nom de carte ; éteinte, rien", async () => {
      const card = await makeCard("MYTHIC");
      await giveBoosters(2);
      vi.stubEnv("DISCORD_BOT_SESSION_ANNOUNCE_ENABLED", "true");
      vi.stubEnv("DISCORD_BOT_TOKEN", "jeton-de-test");
      vi.stubEnv("DISCORD_BOT_GUILD_ID", "111111111111111111");
      vi.stubEnv("DISCORD_BOT_SESSION_CHANNEL_ID", "222222222222222222");
      vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "");
      expect(await actions.openBoosterAction()).toMatchObject({ ok: true });
      expect(mocks.after).not.toHaveBeenCalled();

      vi.stubEnv("TCG_RARE_PULL_ANNOUNCE_ENABLED", "true");
      expect(await actions.openBoosterAction()).toMatchObject({ ok: true });
      expect(mocks.after).toHaveBeenCalledTimes(1);
      await mocks.after.mock.calls[0][0]();
      const [event, ...others] = await db.notificationEvent.findMany({ where: { communityId }, include: { deliveries: true } });
      expect(others).toEqual([]);
      expect(event).toMatchObject({ communityId, eventType: "COMMUNITY_SYSTEM_ANNOUNCE", deliveries: [{ channel: "DISCORD_CHANNEL" }] });
      expect(event.payload).toMatchObject({ recipientDiscordIds: [], embed: { title: "✨ Carte Mythique\u00a0!" } });
      expect(event.payload).not.toHaveProperty("content");
      expect(JSON.stringify(event.payload)).not.toContain(card.name);
    });

    it("page fermée pendant l'animation : dès la réponse, tout est déjà dans l'album et le booster est débité", async () => {
      const card = await makeCard("SUMMIT");
      await giveBoosters(2);
      expect(await actions.openBoosterAction()).toMatchObject({ ok: true, boostersLeft: 1 });
      // Plus aucun appel du navigateur : c'est ce que voit le joueur en revenant.
      const album = ok(await reads.getAlbumGameScreen("jeu-a"));
      expect(album.cards).toEqual([expect.objectContaining({ cardId: card.id, quantity: BOOSTER_SIZE })]);
      expect(ok(await reads.getBoosterScreen()).boosters).toBe(1);
      expect(mocks.revalidate).toHaveBeenCalledWith("/cartes");
    });

    it("deux ouvertures simultanées avec un seul booster : une seule réussit", async () => {
      await makeCard("COMMON");
      await giveBoosters(1);
      const results = await Promise.all([actions.openBoosterAction(), actions.openBoosterAction()]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(await db.boosterOpening.count()).toBe(1);
      expect((await db.boosterBalance.findFirstOrThrow()).count).toBe(0);
    });
  });

  describe("album", () => {
    it("par jeu et par rareté ; exclusive comptée, carte retirée hors décompte, jeu pas encore activé invisible", async () => {
      const [a, , exclusive, retired] = [await makeCard("COMMON"), await makeCard("COMMON"), await makeCard("EPIC", { exclusive: true }), await makeCard("RARE", { active: false })];
      await makeCard("RARE", { setCode: "jeu-b" });
      await makeCard("RARE", { setCode: "futur", active: false });
      await give(a.id, 3); await give(retired.id, 2);
      const screen = ok(await reads.getAlbumGamesScreen());
      expect(screen.overall).toEqual({ owned: 1, total: 4, missing: 3, percent: 25 });
      expect(screen.missingExclusive).toBe(1);
      expect(screen.games).toEqual([
        { key: "jeu-a", name: "Jeu jeu-a", retiredOwned: 1, missingExclusive: 1, completion: { owned: 1, total: 3, missing: 2, percent: 33 }, byRarity: [
          { rarity: "COMMON", owned: 1, total: 2, missing: 1, percent: 50 }, { rarity: "EPIC", owned: 0, total: 1, missing: 1, percent: 0 },
        ] },
        { key: "jeu-b", name: "Jeu jeu-b", retiredOwned: 0, missingExclusive: 0, completion: { owned: 0, total: 1, missing: 1, percent: 0 }, byRarity: [{ rarity: "RARE", owned: 0, total: 1, missing: 1, percent: 0 }] },
      ]);

      const game = ok(await reads.getAlbumGameScreen("jeu-a"));
      expect(game.game).toEqual(screen.games[0]);
      expect(game.cards.map(({ cardId, quantity, spare, recyclable, retired: gone }) => ({ cardId, quantity, spare, recyclable, gone }))).toEqual([
        { cardId: a.id, quantity: 3, spare: 2, recyclable: true, gone: false }, { cardId: retired.id, quantity: 2, spare: 1, recyclable: true, gone: true },
      ]);
      expect(await reads.getAlbumGameScreen("futur")).toEqual(await reads.getAlbumGameScreen("inconnu"));
      await give(exclusive.id, 1);
      expect(ok(await reads.getAlbumGameScreen("jeu-a")).game).toMatchObject({ completion: { owned: 2, missing: 1 }, missingExclusive: 0 });
    });

    it("rien au catalogue, ou rien de possédé : « ok » et vide, distinct des refus", async () => {
      expect(await reads.getAlbumGamesScreen()).toEqual({ state: "ok", overall: { owned: 0, total: 0, missing: 0, percent: 0 }, missingExclusive: 0, games: [], cardsAvailable: false });
      await makeCard("COMMON");
      expect(ok(await reads.getAlbumGameScreen("jeu-a"))).toMatchObject({ game: { completion: { owned: 0, missing: 1 } }, cards: [] });
    });

    it("AUCUNE réponse ne contient quoi que ce soit d'une carte manquante", async () => {
      const cards = [];
      for (const rarity of ["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC", "SUMMIT"] as const) {
        for (let i = 0; i < 4; i += 1) cards.push(await makeCard(rarity, { setCode: i % 2 ? "jeu-a" : "jeu-b", exclusive: i === 3 }));
      }
      const hidden = await makeCard("RARE", { setCode: "futur", active: false });
      const mine = cards.filter((_, index) => index % 4 === 0);
      for (const card of mine) await give(card.id, 3);
      await giveBoosters(1); await giveXp(1000);
      for (const rarity of ["COMMON", "RARE", "EPIC", "LEGENDARY"] as const) await giveFragments(rarity, 5000);
      const other = await makeUser();
      const responses: unknown[] = [];
      const missingBefore = [...cards.filter((card) => !mine.includes(card)), hidden];
      // Actions visant chaque carte manquante : même réponse que pour un identifiant inconnu.
      for (const name of ["recycleCardAction", "setAvatarCardAction", "activateXpBoostAction"] as const) {
        const unknown = await actions[name]({ cardId: "inconnue" });
        expect(unknown).toMatchObject({ ok: false, reason: "refused" });
        responses.push(unknown);
        for (const card of missingBefore) {
          vi.setSystemTime(Date.now() + 61_000); // fenêtre de débit suivante
          expect(await actions[name]({ cardId: card.id })).toEqual(unknown);
        }
      }
      vi.useRealTimers();
      const unknownShowcase = await actions.setShowcaseAction({ cardIds: ["inconnue"] });
      expect(await actions.setShowcaseAction({ cardIds: [missingBefore[0].id] })).toEqual(unknownShowcase);
      expect(await db.cardInventory.count()).toBe(mine.length);

      // Fabrication : refus d'un jeu pas encore activé = refus d'un jeu inconnu ; rareté sans barème ; plus rien à fabriquer.
      const unknownGame = await actions.craftCardAction({ gameKey: "inconnu", rarity: "RARE" });
      expect(unknownGame).toMatchObject({ ok: false, reason: "refused" });
      expect(await actions.craftCardAction({ gameKey: "futur", rarity: "RARE" })).toEqual(unknownGame);
      responses.push(unknownGame, await actions.craftCardAction({ gameKey: "jeu-a", rarity: "SUMMIT" }));
      // « jeu-a » a, par rareté, une carte ordinaire et une exclusive manquantes : la seconde fabrication est refusée.
      const crafted = await actions.craftCardAction({ gameKey: "jeu-a", rarity: "EPIC" });
      expect(crafted).toMatchObject({ ok: true, card: { rarity: "EPIC", setCode: "jeu-a", exclusive: false } });
      const exhausted = await actions.craftCardAction({ gameKey: "jeu-a", rarity: "EPIC" });
      expect(exhausted).toMatchObject({ ok: false, reason: "refused", error: expect.stringContaining("6 cartes exclusives") });
      responses.push(crafted, exhausted);

      // Avant le booster : son tirage peut donner la seule LEGENDARY ordinaire manquante de « jeu-b », et la fabrication serait refusée.
      responses.push(await actions.craftCardAction({ gameKey: "jeu-b", rarity: "LEGENDARY" }));
      responses.push(await actions.openBoosterAction(), await actions.buyBoosterAction());
      responses.push(await actions.setAvatarCardAction({ cardId: mine[0].id }), await actions.setShowcaseAction({ cardIds: [mine[1].id] }));
      responses.push(await actions.recycleCardAction({ cardId: mine[0].id }));
      responses.push(await actions.activateXpBoostAction({ cardId: mine[2].id }));
      for (const response of responses.slice(-7)) expect(response).toMatchObject({ ok: true });
      responses.push(await reads.getBoosterScreen(), await reads.getWorkshopScreen(), await reads.getAlbumGamesScreen(), await reads.getXpBoostScreen());
      for (const key of ["jeu-a", "jeu-b", "futur"]) responses.push(await reads.getAlbumGameScreen(key));
      responses.push(await reads.getMyProfileCardsScreen(), await reads.getMemberProfileCards(other));

      const text = JSON.stringify(responses);
      const owned = new Set((await db.cardInventory.findMany({ where: { userId } })).map((row) => row.cardId));
      const missing = missingBefore.filter((card) => !owned.has(card.id));
      expect(missing.length).toBeGreaterThan(10);
      for (const card of missing) {
        const face = card.metadata as Record<string, unknown>;
        for (const secret of [card.id, card.code, card.name, face.image, face.imageAlt, face.quote, face.number]) expect(text).not.toContain(String(secret));
      }
      expect(text).not.toContain("jamais-publique");
      expect(text).not.toContain("futur");
      expect(text).toContain(mine[0].name);
    }, 60_000);
  });

  describe("recyclage et fabrication", () => {
    it("soldes, barèmes, doublons, fabrications possibles et nombre de manquantes", async () => {
      const [common, single, mythic, exclusive, retired] = [
        await makeCard("COMMON"), await makeCard("RARE"), await makeCard("MYTHIC"), await makeCard("RARE", { exclusive: true }), await makeCard("COMMON", { active: false }),
      ];
      await makeCard("LEGENDARY");
      await give(common.id, 4); await give(single.id, 1); await give(mythic.id, 3); await give(exclusive.id, 2); await give(retired.id, 2);
      await giveFragments("COMMON", 10);
      const screen = ok(await reads.getWorkshopScreen());
      expect(screen.scales).toEqual([
        { rarity: "COMMON", fragments: 10, recycleGain: 1, craftCost: 10 }, { rarity: "RARE", fragments: 0, recycleGain: 5, craftCost: 50 },
        { rarity: "EPIC", fragments: 0, recycleGain: 20, craftCost: 200 }, { rarity: "LEGENDARY", fragments: 0, recycleGain: 100, craftCost: 1000 },
      ]);
      expect(screen.raritiesWithoutScale).toEqual(["MYTHIC", "SUMMIT"]);
      expect(screen.recyclable.map((card) => [card.cardId, card.spare, card.fragmentsPerCopy]).sort()).toEqual([[common.id, 3, 1], [retired.id, 1, 1], [exclusive.id, 1, 5]].sort());
      expect(screen.craft).toEqual([{ key: "jeu-a", name: "Jeu jeu-a", missingExclusive: 0, rarities: [
        { rarity: "COMMON", missing: 0, cost: 10, fragments: 10, blocker: { code: "nothing_missing", message: expect.any(String) } },
        { rarity: "RARE", missing: 0, cost: 50, fragments: 0, blocker: { code: "nothing_missing", message: expect.any(String) } },
        { rarity: "LEGENDARY", missing: 1, cost: 1000, fragments: 0, blocker: { code: "insufficient_fragments", message: expect.stringContaining("1000 fragments") } },
      ] }]);
      expect(screen.missing).toEqual({ total: 1, exclusive: 0, byRarity: [{ rarity: "COMMON", missing: 0 }, { rarity: "RARE", missing: 0 }, { rarity: "LEGENDARY", missing: 1 }, { rarity: "MYTHIC", missing: 0 }] });
    });

    it("atelier : l'annonce par jeu et par rareté dit exactement ce que l'action fera", async () => {
      const [owned, zero] = [await makeCard("COMMON"), await makeCard("COMMON", { setCode: "jeu-b" })];
      await makeCard("COMMON"); await makeCard("RARE", { exclusive: true }); await makeCard("SUMMIT", { exclusive: true });
      await makeCard("MYTHIC", { setCode: "jeu-c" }); await makeCard("COMMON", { setCode: "futur", active: false });
      await give(owned.id, 1); await give(zero.id, 0);
      await giveFragments("COMMON", 20); await giveFragments("RARE", 500);
      const screen = ok(await reads.getWorkshopScreen());
      // « jeu-c » n'a aucune rareté fabricable, « futur » n'est pas activé : absents.
      expect(screen.craft.map(({ key, missingExclusive, rarities }) => [key, missingExclusive, rarities.map((row) => [row.rarity, row.missing, row.blocker?.code ?? null])])).toEqual([
        ["jeu-a", 2, [["COMMON", 1, null], ["RARE", 0, "nothing_missing"]]], ["jeu-b", 0, [["COMMON", 1, null]]],
      ]);
      expect(screen.missing).toMatchObject({ total: 5, exclusive: 2 });
      for (const { key, rarities } of screen.craft) for (const { rarity, blocker } of rarities) {
        const result = await actions.craftCardAction({ gameKey: key, rarity });
        if (blocker) expect(result).toEqual({ ok: false, reason: "refused", error: blocker.message });
        else expect(result).toMatchObject({ ok: true, card: { rarity, setCode: key } });
      }
      expect(await quantityOf(zero.id)).toBe(1);
    });

    it("recycle, garde la dernière copie, puis fabrique la carte manquante", async () => {
      const card = await makeCard("RARE");
      const wanted = await makeCard("RARE");
      await give(card.id, 11);
      expect(await actions.recycleCardAction({ cardId: card.id, count: 10 })).toEqual({ ok: true, recycled: 10, fragmentsGained: 50, rarity: "RARE", fragments: 50, copiesLeft: 1 });
      expect(await actions.recycleCardAction({ cardId: card.id })).toMatchObject({ ok: false, reason: "refused" });
      const face = wanted.metadata as Record<string, unknown>;
      expect(await actions.craftCardAction({ gameKey: "jeu-a", rarity: "RARE" })).toEqual({ ok: true, cost: 50, fragments: 0, card: {
        cardId: wanted.id, code: wanted.code, name: wanted.name, rarity: "RARE", setCode: "jeu-a", image: face.image, imageAlt: face.imageAlt,
        quote: face.quote, number: face.number, game: "Jeu jeu-a", exclusive: false,
      } });
      expect([await quantityOf(card.id), await quantityOf(wanted.id)]).toEqual([1, 1]);
      await makeCard("RARE");
      expect(await actions.craftCardAction({ gameKey: "jeu-a", rarity: "RARE" })).toMatchObject({ ok: false, error: expect.stringMatching(/^Il te manque \d+ fragments?\.$/) });
      expect(mocks.revalidate.mock.calls.filter(([path]) => path === "/missions")).toHaveLength(2); // un recyclage et une fabrication réussis, pas les refus
    });
  });

  describe("avatar et vitrine", () => {
    it("choisit, relit, retire ; carte retirée non choisissable", async () => {
      const cards = [await makeCard("COMMON"), await makeCard("RARE"), await makeCard("EPIC"), await makeCard("EPIC")];
      const retired = await makeCard("COMMON", { active: false });
      for (const card of [...cards, retired]) await give(card.id, 1);
      expect(ok(await reads.getMyProfileCardsScreen())).toMatchObject({ avatar: null, showcase: [], showcaseMax: 3 });
      expect(await actions.setAvatarCardAction({ cardId: cards[0].id })).toEqual({ ok: true, avatarCardId: cards[0].id });
      const chosen = [cards[2].id, cards[0].id, cards[1].id];
      expect(await actions.setShowcaseAction({ cardIds: chosen })).toEqual({ ok: true, showcaseCardIds: chosen });
      expect(await actions.setShowcaseAction({ cardIds: cards.map((card) => card.id) })).toMatchObject({ ok: false, error: expect.stringContaining("3 cartes") });
      expect(await actions.setAvatarCardAction({ cardId: retired.id })).toMatchObject({ ok: false, reason: "refused" });
      const screen = ok(await reads.getMyProfileCardsScreen());
      expect(screen.avatar).toMatchObject({ cardId: cards[0].id, image: (cards[0].metadata as { image: string }).image });
      expect(screen.showcase.map((card) => card.cardId)).toEqual(chosen);
      expect(screen.eligible.map((card) => card.cardId)).toEqual(cards.map((card) => card.id));
      expect(await actions.clearAvatarCardAction()).toEqual({ ok: true });
      expect(await actions.setShowcaseAction({ cardIds: [] })).toEqual({ ok: true, showcaseCardIds: [] });
      expect(ok(await reads.getMyProfileCardsScreen())).toMatchObject({ avatar: null, showcase: [] });
    });

    it("profil d'un autre membre : seulement ses cartes choisies ; hors communauté ou inconnu, même réponse", async () => {
      const [shown, kept] = [await makeCard("RARE"), await makeCard("COMMON")];
      await give(shown.id, 5); await give(kept.id, 1);
      await actions.setAvatarCardAction({ cardId: shown.id });
      signIn(await makeUser());
      const profile = ok(await reads.getMemberProfileCards(userId)).profile;
      expect(profile).toMatchObject({ avatar: { cardId: shown.id }, showcase: [] });
      expect(profile?.avatar).not.toHaveProperty("quantity");
      expect(JSON.stringify(profile)).not.toContain(kept.id);
      const outsider = await makeUser([otherCommunityId]);
      for (const target of [outsider, "inconnu", "a\u0000b"]) expect(await reads.getMemberProfileCards(target)).toEqual({ state: "ok", profile: null });
    });
  });

  describe("boost d'XP", () => {
    it("compteur restant 2 → 1 → 0, avec la raison de chaque blocage", async () => {
      const card = await makeCard("COMMON");
      const [exclusive, mythic, single] = [await makeCard("RARE", { exclusive: true }), await makeCard("MYTHIC"), await makeCard("RARE")];
      expect(ok(await reads.getXpBoostScreen()).blocker).toMatchObject({ code: "no_duplicate" });
      await give(card.id, 4); await give(exclusive.id, 2); await give(mythic.id, 2); await give(single.id, 1);
      const first = ok(await reads.getXpBoostScreen());
      expect(first).toMatchObject({ active: null, dailyCap: XP_BOOST_DAILY_CAP, usedToday: 0, remainingToday: 2, blocker: null });
      expect(first.usable.map((row) => [row.cardId, row.spare, row.percent, row.durationMs])).toEqual([[card.id, 3, 5, 3_600_000]]);
      expect(first.scale.map((row) => row.rarity)).toEqual(["COMMON", "RARE", "EPIC", "LEGENDARY"]);

      expect(await actions.activateXpBoostAction({ cardId: card.id })).toMatchObject({ ok: true, percent: 5, copiesLeft: 3 });
      const second = ok(await reads.getXpBoostScreen());
      expect(second).toMatchObject({ active: { percent: 5, rarity: "COMMON" }, usedToday: 1, remainingToday: 1, blocker: { code: "boost_active" } });
      expect(await actions.activateXpBoostAction({ cardId: card.id })).toMatchObject({ ok: false, reason: "refused" });

      const expire = () => db.cardXpBoost.updateMany({ data: { startsAt: new Date(Date.now() - 2000), expiresAt: new Date(Date.now() - 1000) } });
      await expire();
      expect(await actions.activateXpBoostAction({ cardId: card.id })).toMatchObject({ ok: true, copiesLeft: 2 });
      await expire();
      expect(ok(await reads.getXpBoostScreen())).toMatchObject({ active: null, usedToday: 2, remainingToday: 0, blocker: { code: "daily_cap" } });
      expect(await actions.activateXpBoostAction({ cardId: card.id })).toMatchObject({ ok: false, reason: "refused" });
      expect(await quantityOf(card.id)).toBe(2);
      expect(mocks.revalidate).not.toHaveBeenCalledWith("/missions"); // aucune mission ne dépend d'un boost
    });
  });

  it("isolation : rien de l'autre communauté n'est lu ni consommé", async () => {
    const card = await makeCard("COMMON");
    await db.membership.create({ data: { communityId: otherCommunityId, userId, status: "ACTIVE" } });
    await give(card.id, 9, userId, otherCommunityId);
    await giveBoosters(4, otherCommunityId);
    await db.fragmentBalance.create({ data: { communityId: otherCommunityId, userId, rarity: "COMMON", amount: 500 } });
    await db.boosterLedger.create({ data: { communityId: otherCommunityId, userId, source: "DAILY_PLAY", sourceId: boosterDayKey(new Date()), dayKey: boosterDayKey(new Date()) } });
    expect(ok(await reads.getBoosterScreen())).toMatchObject({ boosters: 0, freeBoosterToday: "not_yet" });
    expect(ok(await reads.getAlbumGamesScreen()).overall).toMatchObject({ owned: 0, total: 1 });
    expect(ok(await reads.getWorkshopScreen())).toMatchObject({ recyclable: [], craft: [{ rarities: [{ missing: 1, fragments: 0, blocker: { code: "insufficient_fragments" } }] }], missing: { total: 1 } });
    expect(ok(await reads.getXpBoostScreen()).usable).toEqual([]);
    expect(ok(await reads.getMyProfileCardsScreen()).eligible).toEqual([]);
    expect(await actions.openBoosterAction()).toMatchObject({ ok: false });
    expect(await actions.craftCardAction({ gameKey: "jeu-a", rarity: "COMMON" })).toMatchObject({ ok: false, reason: "refused" });
    for (const name of ["recycleCardAction", "setAvatarCardAction", "activateXpBoostAction"] as const) {
      expect(await actions[name]({ cardId: card.id })).toMatchObject({ ok: false, reason: "refused" });
    }
    expect(await db.cardInventory.findMany({ select: { communityId: true, quantity: true } })).toEqual([{ communityId: otherCommunityId, quantity: 9 }]);
    expect(await db.boosterBalance.findFirstOrThrow({ where: { communityId: otherCommunityId } })).toMatchObject({ count: 4 });
  });
});
