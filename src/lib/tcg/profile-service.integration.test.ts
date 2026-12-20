import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[tcg-profile] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("TCG : avatar et vitrine du profil (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./profile-service");
  let duplicates: typeof import("./duplicate-service");
  let serial = 0;
  let communityId: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./profile-service");
    duplicates = await import("./duplicate-service");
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
    const u = await db.user.create({ data: { discordId: `prf-${++serial}`, discordName: `Joueur ${serial}` } });
    if (cId) await db.membership.create({ data: { communityId: cId, userId: u.id, status: "ACTIVE" } });
    return u;
  };
  const makeCard = (code: string, extra: { active?: boolean; rarity?: "COMMON" | "RARE" } = {}) =>
    db.card.create({ data: { code, name: `Carte ${code}`, rarity: extra.rarity ?? "COMMON", active: extra.active ?? true } });
  const give = (userId: string, cardId: string, quantity: number, cId = communityId) =>
    db.cardInventory.create({ data: { communityId: cId, userId, cardId, quantity } });
  const row = (userId: string, cId = communityId) =>
    db.profileCustomization.findUnique({ where: { communityId_userId: { communityId: cId, userId } } });

  describe("interrupteurs", () => {
    it.each([["TCG_ENABLED"], ["TCG_USAGES_ENABLED"]])("%s éteint : écritures refusées, lecture vide, rien n'est écrit", async (name) => {
      const u = await makeUser();
      const card = await makeCard("a");
      await give(u.id, card.id, 1);
      vi.stubEnv(name, "");
      expect(await svc.setAvatarCard(u.id, communityId, card.id)).toMatchObject({ ok: false });
      expect(await svc.setShowcase(u.id, communityId, [card.id])).toMatchObject({ ok: false });
      expect(await svc.clearAvatarCard(u.id, communityId)).toMatchObject({ ok: false });
      expect(await svc.getProfileCards(u.id, u.id, communityId)).toEqual({ state: "disabled", avatar: null, showcase: [] });
      expect(await row(u.id)).toBeNull();
    });
  });

  describe("avatar", () => {
    it("choisit une carte possédée, la lit, puis la retire", async () => {
      const u = await makeUser();
      const card = await makeCard("a", { rarity: "RARE" });
      await give(u.id, card.id, 1);
      expect(await svc.setAvatarCard(u.id, communityId, card.id)).toEqual({ ok: true, avatarCardId: card.id });
      const cards = await svc.getProfileCards(u.id, u.id, communityId);
      expect(cards.state).toBe("ok");
      expect(cards.avatar).toMatchObject({ cardId: card.id, code: "a", rarity: "RARE" });
      expect(cards.avatar).not.toHaveProperty("quantity");
      expect(await svc.clearAvatarCard(u.id, communityId)).toEqual({ ok: true });
      expect((await svc.getProfileCards(u.id, u.id, communityId)).avatar).toBeNull();
    });

    it("refuse une carte non possédée, à quantité 0, inconnue ou désactivée", async () => {
      const u = await makeUser();
      const other = await makeUser();
      const notOwned = await makeCard("a");
      const zero = await makeCard("b");
      const inactive = await makeCard("c", { active: false });
      await give(other.id, notOwned.id, 3);
      await give(u.id, zero.id, 0);
      await give(u.id, inactive.id, 1);
      for (const id of [notOwned.id, zero.id, inactive.id, "inconnue", ""]) {
        expect(await svc.setAvatarCard(u.id, communityId, id)).toMatchObject({ ok: false });
      }
      expect(await row(u.id)).toBeNull();
    });

    it("refuse un non-membre", async () => {
      const outsider = await makeUser(null);
      const card = await makeCard("a");
      await give(outsider.id, card.id, 1);
      expect(await svc.setAvatarCard(outsider.id, communityId, card.id)).toMatchObject({ ok: false });
    });

    it("repli : carte désactivée ou plus possédée = pas d'avatar carte, sans erreur, choix conservé en base", async () => {
      const u = await makeUser();
      const card = await makeCard("a");
      await give(u.id, card.id, 1);
      await svc.setAvatarCard(u.id, communityId, card.id);
      await db.card.update({ where: { id: card.id }, data: { active: false } });
      expect(await svc.getProfileCards(u.id, u.id, communityId)).toEqual({ state: "ok", avatar: null, showcase: [] });
      expect((await row(u.id))?.avatarCardId).toBe(card.id);
      await db.card.update({ where: { id: card.id }, data: { active: true } });
      expect((await svc.getProfileCards(u.id, u.id, communityId)).avatar?.cardId).toBe(card.id);
      await db.cardInventory.updateMany({ where: { userId: u.id, cardId: card.id }, data: { quantity: 0 } });
      expect((await svc.getProfileCards(u.id, u.id, communityId)).avatar).toBeNull();
    });

    it("le recyclage ne peut pas faire perdre la carte choisie (1 exemplaire gardé)", async () => {
      const u = await makeUser();
      const card = await makeCard("a");
      await give(u.id, card.id, 3);
      await svc.setAvatarCard(u.id, communityId, card.id);
      expect(await duplicates.recycleDuplicates(u.id, communityId, card.id, 2)).toMatchObject({ ok: true });
      expect(await duplicates.recycleDuplicates(u.id, communityId, card.id, 1)).toMatchObject({ ok: false });
      expect((await svc.getProfileCards(u.id, u.id, communityId)).avatar?.cardId).toBe(card.id);
    });
  });

  describe("vitrine", () => {
    it("enregistre 1 à 3 cartes dans l'ordre choisi, la remplace, puis la vide", async () => {
      const u = await makeUser();
      const [a, b, c] = [await makeCard("a"), await makeCard("b"), await makeCard("c")];
      for (const card of [a, b, c]) await give(u.id, card.id, 1);
      expect(await svc.setShowcase(u.id, communityId, [c.id, a.id, b.id])).toEqual({ ok: true, showcaseCardIds: [c.id, a.id, b.id] });
      expect((await svc.getProfileCards(u.id, u.id, communityId)).showcase.map((x) => x.code)).toEqual(["c", "a", "b"]);
      expect(await svc.setShowcase(u.id, communityId, [b.id])).toMatchObject({ ok: true });
      expect((await svc.getProfileCards(u.id, u.id, communityId)).showcase.map((x) => x.code)).toEqual(["b"]);
      expect(await svc.setShowcase(u.id, communityId, [])).toMatchObject({ ok: true });
      expect((await svc.getProfileCards(u.id, u.id, communityId)).showcase).toEqual([]);
    });

    it("refuse plus de 3 cartes, un doublon, une carte non possédée ou désactivée (rien n'est écrit)", async () => {
      const u = await makeUser();
      const cards = [await makeCard("a"), await makeCard("b"), await makeCard("c"), await makeCard("d")];
      const inactive = await makeCard("z", { active: false });
      for (const card of [...cards, inactive]) await give(u.id, card.id, 1);
      const notOwned = await makeCard("n");
      expect(await svc.setShowcase(u.id, communityId, cards.map((x) => x.id))).toMatchObject({ ok: false, error: expect.stringContaining("3") });
      expect(await svc.setShowcase(u.id, communityId, [cards[0].id, cards[0].id])).toMatchObject({ ok: false });
      expect(await svc.setShowcase(u.id, communityId, [cards[0].id, notOwned.id])).toMatchObject({ ok: false });
      expect(await svc.setShowcase(u.id, communityId, [cards[0].id, inactive.id])).toMatchObject({ ok: false });
      expect(await row(u.id)).toBeNull();
    });

    it("un refus conserve la vitrine précédente", async () => {
      const u = await makeUser();
      const a = await makeCard("a");
      const n = await makeCard("n");
      await give(u.id, a.id, 1);
      await svc.setShowcase(u.id, communityId, [a.id]);
      expect(await svc.setShowcase(u.id, communityId, [a.id, n.id])).toMatchObject({ ok: false });
      expect((await row(u.id))?.showcaseCardIds).toEqual([a.id]);
    });

    it("repli : une carte désactivée ou plus possédée disparaît de la vitrine, les autres restent dans l'ordre", async () => {
      const u = await makeUser();
      const [a, b, c] = [await makeCard("a"), await makeCard("b"), await makeCard("c")];
      for (const card of [a, b, c]) await give(u.id, card.id, 1);
      await svc.setShowcase(u.id, communityId, [a.id, b.id, c.id]);
      await db.card.update({ where: { id: a.id }, data: { active: false } });
      await db.cardInventory.updateMany({ where: { userId: u.id, cardId: c.id }, data: { quantity: 0 } });
      expect((await svc.getProfileCards(u.id, u.id, communityId)).showcase.map((x) => x.code)).toEqual(["b"]);
    });

    it("le même exemplaire peut servir d'avatar et de vitrine ; l'enregistrement d'un champ ne touche pas l'autre", async () => {
      const u = await makeUser();
      const a = await makeCard("a");
      await give(u.id, a.id, 1);
      await svc.setAvatarCard(u.id, communityId, a.id);
      await svc.setShowcase(u.id, communityId, [a.id]);
      const cards = await svc.getProfileCards(u.id, u.id, communityId);
      expect(cards.avatar?.cardId).toBe(a.id);
      expect(cards.showcase).toHaveLength(1);
    });
  });

  describe("lecture et isolation", () => {
    it("rien tant que le joueur n'a rien choisi", async () => {
      const viewer = await makeUser();
      const target = await makeUser();
      expect(await svc.getProfileCards(viewer.id, target.id, communityId)).toEqual({ state: "ok", avatar: null, showcase: [] });
    });

    it("un membre actif voit les cartes choisies d'un autre, sans quantité ni cartes non choisies", async () => {
      const viewer = await makeUser();
      const target = await makeUser();
      const a = await makeCard("a");
      const secret = await makeCard("s");
      await give(target.id, a.id, 4);
      await give(target.id, secret.id, 2);
      await svc.setShowcase(target.id, communityId, [a.id]);
      const cards = await svc.getProfileCards(viewer.id, target.id, communityId);
      expect(cards.showcase.map((x) => x.code)).toEqual(["a"]);
      expect(JSON.stringify(cards)).not.toContain(secret.id);
      expect(JSON.stringify(cards)).not.toContain("quantity");
    });

    it("lecture refusée à un non-membre, et rien sur un joueur qui n'est plus membre", async () => {
      const target = await makeUser();
      const outsider = await makeUser(null);
      const member = await makeUser();
      const a = await makeCard("a");
      await give(target.id, a.id, 1);
      await svc.setAvatarCard(target.id, communityId, a.id);
      expect(await svc.getProfileCards(outsider.id, target.id, communityId)).toEqual({ state: "not_member", avatar: null, showcase: [] });
      await db.membership.updateMany({ where: { userId: target.id }, data: { status: "REMOVED" } });
      expect(await svc.getProfileCards(member.id, target.id, communityId)).toMatchObject({ state: "not_member", avatar: null });
    });

    it("profil masqué (PROFILE_VISIBILITY_ENABLED) : rien pour un autre membre, visible pour son propriétaire", async () => {
      const viewer = await makeUser();
      const target = await makeUser();
      const a = await makeCard("a");
      await give(target.id, a.id, 1);
      await svc.setAvatarCard(target.id, communityId, a.id);
      await db.userProfileVisibility.create({ data: { userId: target.id, visibility: "HIDDEN" } });
      // Sans PROFILE_VISIBILITY_ENABLED, la visibilité du profil n'est pas appliquée (comme partout ailleurs).
      expect((await svc.getProfileCards(viewer.id, target.id, communityId)).avatar?.cardId).toBe(a.id);
      vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
      expect(await svc.getProfileCards(viewer.id, target.id, communityId)).toEqual({ state: "hidden", avatar: null, showcase: [] });
      expect((await svc.getProfileCards(target.id, target.id, communityId)).avatar?.cardId).toBe(a.id);
    });

    it("isolation de communauté : l'inventaire d'une autre communauté ne permet pas de choisir, et chaque choix reste propre à la sienne", async () => {
      const other = await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE", discordGuildId: "g-autre" } });
      const u = await makeUser();
      await db.membership.create({ data: { communityId: other.id, userId: u.id, status: "ACTIVE" } });
      const a = await makeCard("a");
      await give(u.id, a.id, 1, other.id);
      // Possédée seulement dans l'autre communauté : refus dans la communauté par défaut.
      expect(await svc.setAvatarCard(u.id, communityId, a.id)).toMatchObject({ ok: false });
      expect(await svc.setAvatarCard(u.id, other.id, a.id)).toMatchObject({ ok: true });
      expect((await svc.getProfileCards(u.id, u.id, other.id)).avatar?.cardId).toBe(a.id);
      expect((await svc.getProfileCards(u.id, u.id, communityId)).avatar).toBeNull();
      expect(await row(u.id)).toBeNull();
      expect((await row(u.id, other.id))?.avatarCardId).toBe(a.id);
    });

    it("l'enregistrement d'une carte conserve le reste de la personnalisation du profil", async () => {
      const u = await makeUser();
      const a = await makeCard("a");
      await give(u.id, a.id, 1);
      await db.profileCustomization.create({ data: { communityId, userId: u.id, titleId: "titre-x", showcaseBadgeIds: ["b1", "b2", "b3"] } });
      await svc.setAvatarCard(u.id, communityId, a.id);
      expect(await row(u.id)).toMatchObject({ titleId: "titre-x", showcaseBadgeIds: ["b1", "b2", "b3"], avatarCardId: a.id });
    });
  });
});
