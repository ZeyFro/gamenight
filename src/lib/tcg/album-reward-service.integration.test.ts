import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardRarity, PrismaClient } from "@prisma/client";
import { friendPairKey } from "@/lib/friends-rules";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ announce: vi.fn(), notify: vi.fn(), logError: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
vi.mock("@/lib/discord-badge-unlocked", () => ({ announceBadgeUnlocked: mocks.announce }));
vi.mock("@/lib/notifications", () => ({ createNotification: mocks.notify }));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: mocks.logError } }));

if (!TEST_DATABASE_URL) console.warn("[tcg-album-reward] Postgres local absent : intégrations SKIPPÉES.");

const TITLE = "ptitle-album";
const AURA = "aura-poussiere-cosmique";

describe.skipIf(!TEST_DATABASE_URL)("TCG : récompense d'un jeu complété (Postgres local)", () => {
  let db: PrismaClient;
  let rewards: typeof import("./album-reward-service");
  let boosters: typeof import("./booster-service");
  let duplicates: typeof import("./duplicate-service");
  let reads: typeof import("./screen-reads");
  let profile: typeof import("@/lib/profile-customization");
  let seedBadges: typeof import("@/lib/seed-badges").seedBadges;
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    rewards = await import("./album-reward-service");
    boosters = await import("./booster-service");
    duplicates = await import("./duplicate-service");
    reads = await import("./screen-reads");
    profile = await import("@/lib/profile-customization");
    ({ seedBadges } = await import("@/lib/seed-badges"));
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Badge", "Card", "Membership", "Community", "User", "RateLimitWindow" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("TCG_USAGES_ENABLED", "true");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    vi.stubEnv("MISSIONS_ENABLED", "");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    userId = await makeUser([communityId, otherCommunityId]);
    await seedBadges();
    vi.clearAllMocks();
  }, 30_000);
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  const makeUser = async (communities = [communityId]) => {
    const user = await db.user.create({ data: { discordId: `album-${++serial}`, discordName: `Joueur ${serial}` } });
    for (const id of communities) await db.membership.create({ data: { communityId: id, userId: user.id, status: "ACTIVE" } });
    return user.id;
  };
  const makeCard = async (options: { setCode?: string; rarity?: CardRarity; exclusive?: boolean; active?: boolean } = {}) => {
    const { setCode = "jeu-a", rarity = "COMMON", exclusive, active = true } = options;
    const n = ++serial;
    return (await db.card.create({ data: { code: `c-${n}`, name: `Carte ${n}`, rarity, setCode, active, metadata: { game: `Jeu ${setCode}`, ...(exclusive ? { exclusive } : {}) } } })).id;
  };
  const give = (cardId: string, quantity = 1, owner = userId, cid = communityId) =>
    db.cardInventory.create({ data: { communityId: cid, userId: owner, cardId, quantity } });
  const sync = (owner = userId, cid = communityId) => rewards.syncAlbumRewards(owner, cid);
  const entitlements = async (owner = userId, cid = communityId) =>
    (await db.profileEntitlement.findMany({ where: { userId: owner, communityId: cid }, orderBy: { key: "asc" } })).map((row) => row.key);
  const badges = async (owner = userId, cid = communityId) =>
    (await db.userBadge.findMany({ where: { userId: owner, communityId: cid }, include: { badge: true } })).map((row) => row.badge.name);
  const expectReward = async (owner = userId, cid = communityId, games = ["jeu-a"]) => {
    expect(await entitlements(owner, cid)).toEqual([AURA, TITLE, ...games.map((key) => `tcg-album:${key}`)]);
    expect(await badges(owner, cid)).toEqual(["Album complet"]);
  };
  const expectNothing = async (owner = userId, cid = communityId) => {
    expect(await entitlements(owner, cid)).toEqual([]);
    expect(await badges(owner, cid)).toEqual([]);
  };
  const read = (owner = userId, cid = communityId) => reads.readAlbumRewards({ userId: owner, communityId: cid });

  describe("condition", () => {
    it("une carte manquante sur cent : rien", async () => {
      const cards = Array.from({ length: 100 }, (_, i) => ({ id: `centaine-${i}`, code: `centaine-${i}`, name: `Carte ${i}`, rarity: "COMMON" as const, setCode: "jeu-a" }));
      await db.card.createMany({ data: cards });
      await db.cardInventory.createMany({ data: cards.slice(1).map(({ id: cardId }) => ({ communityId, userId, cardId, quantity: 3 })) });
      await sync();
      await expectNothing();
    });

    it("100 %, exclusive comprise : badge, titre et aura, sans XP, annonce ni notification", async () => {
      await give(await makeCard());
      await give(await makeCard({ rarity: "SUMMIT", exclusive: true }));
      await sync();
      await expectReward();
      expect(await db.xpEvent.count()).toBe(0);
      expect(mocks.announce).not.toHaveBeenCalled();
      expect(mocks.notify).not.toHaveBeenCalled();
    });

    it("il ne manque qu'une exclusive : rien", async () => {
      await give(await makeCard());
      await makeCard({ exclusive: true });
      await sync();
      await expectNothing();
    });

    it("une ligne d'inventaire à 0 ne compte pas", async () => {
      await give(await makeCard(), 0);
      await sync();
      await expectNothing();
    });

    it("carte retirée du catalogue : manquante, elle ne bloque pas ; possédée, elle ne remplace pas une carte active", async () => {
      const kept = await makeCard();
      await makeCard({ active: false });
      await give(await makeCard({ active: false }));
      await sync();
      await expectNothing();
      await give(kept);
      await sync();
      await expectReward();
    });

    it("le retrait de la dernière carte manquante est rattrapé à la lecture de l'album", async () => {
      await give(await makeCard());
      const missing = await makeCard();
      expect((await read()).completedGames).toEqual([]);
      await db.card.update({ where: { id: missing }, data: { active: false } });
      expect((await read()).completedGames).toMatchObject([{ key: "jeu-a", missing: 0 }]);
      await expectReward();
    });

    it("les cartes sans jeu (« Autres cartes ») ne forment pas un jeu", async () => {
      await give(await makeCard({ setCode: "" }));
      await give(await makeCard({ setCode: "autres" }));
      await sync();
      await expectNothing();
    });

    it("nom de jeu de 80 caractères : la clé tient dans la colonne et reste reconnue", async () => {
      const setCode = "j".repeat(80);
      await give(await makeCard({ setCode }));
      expect((await read()).completedGames).toMatchObject([{ key: setCode }]);
      expect(rewards.albumMarkerKey(setCode)).not.toBe(rewards.albumMarkerKey(`${"j".repeat(79)}k`));
      expect(rewards.albumMarkerKey(setCode).length).toBeLessThanOrEqual(64);
    });
  });

  describe("une seule fois", () => {
    it("rejeu et passages simultanés : une récompense, date d'obtention inchangée", async () => {
      await give(await makeCard());
      await Promise.all(Array.from({ length: 6 }, () => sync()));
      await expectReward();
      const before = await db.profileEntitlement.findMany({ orderBy: { key: "asc" } });
      await sync();
      expect(await db.profileEntitlement.findMany({ orderBy: { key: "asc" } })).toEqual(before);
      expect(await db.userBadge.count()).toBe(1);
    });

    it("deux boosters ouverts en même temps terminent l'album : une récompense", async () => {
      await makeCard();
      await db.boosterBalance.create({ data: { communityId, userId, count: 2 } });
      const results = await Promise.all([boosters.openBooster(userId, communityId), boosters.openBooster(userId, communityId)]);
      expect(results.map((result) => result.ok)).toEqual([true, true]);
      await expectReward();
      expect(mocks.logError).not.toHaveBeenCalled();
    });

    it("un second jeu complété est noté, sans redonner le badge ni le titre", async () => {
      await give(await makeCard());
      await sync();
      await give(await makeCard({ setCode: "jeu-b" }));
      await sync();
      await expectReward(userId, communityId, ["jeu-a", "jeu-b"]);
      expect((await read()).completedGames.map((game) => game.key)).toEqual(["jeu-a", "jeu-b"]);
    });

    it("par communauté et par membre", async () => {
      const card = await makeCard();
      const friend = await makeUser();
      await give(card);
      await Promise.all([sync(), sync(userId, otherCommunityId), sync(friend)]);
      await expectReward();
      await expectNothing(userId, otherCommunityId);
      await expectNothing(friend);
      await give(card, 1, userId, otherCommunityId);
      await sync(userId, otherCommunityId);
      await expectReward(userId, otherCommunityId);
    });

    it("une carte ajoutée ensuite, ou un recyclage, ne retire rien", async () => {
      const card = await makeCard();
      await give(card, 2);
      await sync();
      await makeCard();
      expect(await duplicates.recycleDuplicates(userId, communityId, card)).toMatchObject({ ok: true });
      await sync();
      await expectReward();
      expect(await read()).toMatchObject({
        completedGames: [{ key: "jeu-a", name: "Jeu jeu-a", completedAt: expect.any(Date), missing: 1 }],
        badges: [{ name: "Album complet", obtainedAt: expect.any(Date) }],
        cosmetics: [{ id: AURA, kind: "FRAME_FX", obtainedAt: expect.any(Date) }, { id: TITLE, kind: "PROFILE_TITLE", obtainedAt: expect.any(Date) }],
      });
    });

    it("complète ce qui manque : badge et cosmétique créés après coup, même si le jeu a grandi depuis", async () => {
      await db.badge.deleteMany({ where: { name: "Album complet" } });
      await give(await makeCard());
      await sync();
      expect(await badges()).toEqual([]);
      await db.profileEntitlement.delete({ where: { communityId_userId_key_source: { communityId, userId, key: TITLE, source: "EARNED" } } });
      await makeCard();
      await seedBadges();
      await sync();
      await expectReward();
    });

    it("un titre révoqué par un administrateur n'est pas redonné", async () => {
      await give(await makeCard());
      await sync();
      await db.profileEntitlement.updateMany({ where: { key: TITLE }, data: { revokedAt: new Date() } });
      await sync();
      expect((await db.profileEntitlement.findFirstOrThrow({ where: { key: TITLE } })).revokedAt).not.toBeNull();
      expect((await read()).cosmetics).toMatchObject([{ id: AURA, obtainedAt: expect.any(Date) }, { id: TITLE, obtainedAt: null }]);
    });

    it("un badge à plusieurs albums attend son seuil ; un badge désactivé n'est pas donné", async () => {
      const base = { icon: "📚", description: "x", category: "ENGAGEMENT" as const, rarity: "EPIC" as const, modifiedById: userId };
      await db.badge.create({ data: { ...base, name: "Deux albums", criteria: { type: "ALBUMS_COMPLETED", count: 2 } } });
      await db.badge.create({ data: { ...base, name: "Fermé", active: false, criteria: { type: "ALBUMS_COMPLETED", count: 1 } } });
      await give(await makeCard());
      await sync();
      expect(await badges()).toEqual(["Album complet"]);
      expect((await read()).badges.map((badge) => [badge.name, badge.obtainedAt !== null])).toEqual([["Album complet", true], ["Deux albums", false]]);
      await give(await makeCard({ setCode: "jeu-b" }));
      await sync();
      expect((await badges()).sort()).toEqual(["Album complet", "Deux albums"]);
    });
  });

  describe("voies d'obtention", () => {
    it("booster : la dernière carte donne la récompense", async () => {
      await makeCard();
      await db.boosterBalance.create({ data: { communityId, userId, count: 1 } });
      expect(await boosters.openBooster(userId, communityId)).toMatchObject({ ok: true });
      await expectReward();
    });

    it("fabrication", async () => {
      await makeCard();
      await db.fragmentBalance.create({ data: { communityId, userId, rarity: "COMMON", amount: 10 } });
      expect(await duplicates.craftMissingCard(userId, communityId, { gameKey: "jeu-a", rarity: "COMMON" })).toMatchObject({ ok: true });
      await expectReward();
    });

    it("échange : les deux membres", async () => {
      const [a, b] = [await makeCard({ setCode: "jeu-a" }), await makeCard({ setCode: "jeu-b" })];
      const friend = await makeUser();
      await db.friendship.create({ data: { requesterId: userId, addresseeId: friend, pairKey: friendPairKey(userId, friend), status: "ACCEPTED" } });
      await give(a, 2);
      await give(b, 2, friend);
      expect(await duplicates.executeCardTrade({ initiatorId: userId, partnerId: friend, communityId, offeredCardId: a, requestedCardId: b })).toMatchObject({ ok: true });
      await expectReward(userId, communityId, ["jeu-a", "jeu-b"]);
      await expectReward(friend, communityId, ["jeu-a", "jeu-b"]);
    });

    it("une panne de la récompense ne fait pas échouer l'ouverture ; la lecture de l'album la rattrape", async () => {
      await makeCard();
      await db.boosterBalance.create({ data: { communityId, userId, count: 1 } });
      const findMany = vi.spyOn(db.badge, "findMany").mockRejectedValueOnce(new Error("panne"));
      expect(await boosters.openBooster(userId, communityId)).toMatchObject({ ok: true });
      expect(findMany).toHaveBeenCalledOnce();
      expect(mocks.logError).toHaveBeenCalledWith("tcg-album-reward", expect.any(Error), { hook: "booster-opened" });
      await expectNothing();
      await read();
      await expectReward();
    });
  });

  it("le titre s'équipe et s'affiche par la personnalisation existante, qui rattrape aussi la récompense", async () => {
    await give(await makeCard());
    expect(await profile.saveCustomization(userId, communityId, { titleId: TITLE })).toBe("not_owned");
    const state = await profile.getCustomizationState(userId, communityId);
    expect(state.owned.has(TITLE)).toBe(true);
    expect(state.unlockedBadges.map((badge) => badge.name)).toEqual(["Album complet"]);
    expect([...state.owned].filter((id) => id.startsWith("tcg-album:"))).toEqual([]);
    expect(await profile.saveCustomization(userId, communityId, { titleId: TITLE })).toBe("saved");
    expect((await profile.loadProfilePresentation(userId, userId))?.title?.name).toBe("Maître de l'album");
  });

  it("jeu complété avant l’aura : donnée une seule fois au passage suivant, même si le jeu a grandi, puis équipable", async () => {
    await give(await makeCard());
    await sync();
    // État d’avant l’aura : marqueur, titre et badge seulement.
    await db.profileEntitlement.deleteMany({ where: { key: AURA } });
    await makeCard();
    await sync();
    await expectReward();
    const granted = await db.profileEntitlement.findMany({ where: { key: AURA } });
    expect(granted).toHaveLength(1);
    await sync();
    expect(await db.profileEntitlement.findMany({ where: { key: AURA } })).toEqual(granted);
    expect(await profile.saveCustomization(userId, communityId, { frameFxId: AURA })).toBe("saved");
    expect((await profile.loadProfilePresentation(userId, userId))?.frameFx?.id).toBe(AURA);
  });

  it("aura : jamais gagnée sans album complet, ni par la synchronisation générale", async () => {
    await give(await makeCard());
    await makeCard();
    await sync();
    const state = await profile.getCustomizationState(userId, communityId);
    expect(state.owned.has(AURA)).toBe(false);
    expect(await profile.saveCustomization(userId, communityId, { frameFxId: AURA })).toBe("not_owned");
  });

  it.each(["TCG_ENABLED", "TCG_USAGES_ENABLED"])("%s éteint : rien n'est lu ni donné, et le badge n'est pas créé", async (name) => {
    await give(await makeCard());
    vi.stubEnv(name, "");
    const query = vi.spyOn(db, "$queryRaw");
    await sync();
    expect(query).not.toHaveBeenCalled();
    await expectNothing();
    await db.badge.deleteMany({ where: { name: "Album complet" } });
    await seedBadges();
    expect(await db.badge.count({ where: { name: "Album complet" } })).toBe(0);
  });

  it("membre parti : rien n'est donné", async () => {
    await give(await makeCard());
    await db.membership.updateMany({ where: { userId, communityId }, data: { status: "REMOVED" } });
    await sync();
    await expectNothing();
  });
});
