import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
// Jamais de vraie annonce Discord depuis un test.
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));

if (!TEST_DATABASE_URL) console.warn("[tcg-xp-boost] Postgres local absent : intégrations SKIPPÉES.");

const HOUR = 3600 * 1000;

describe.skipIf(!TEST_DATABASE_URL)("TCG : boost d'XP par doublon (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./xp-boost-service");
  let xp: typeof import("@/lib/xp-actions");
  let serial = 0;
  let communityId: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./xp-boost-service");
    xp = await import("@/lib/xp-actions");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("TCG_USAGES_ENABLED", "true");
    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const makeUser = async (cId: string | null = communityId) => {
    const u = await db.user.create({ data: { discordId: `xb-${++serial}`, discordName: `Joueur ${serial}` } });
    if (cId) await db.membership.create({ data: { communityId: cId, userId: u.id, status: "ACTIVE" } });
    return u;
  };
  const makeCard = (rarity: "COMMON" | "RARE" | "EPIC" | "LEGENDARY" | "MYTHIC" | "SUMMIT", metadata: object = {}) =>
    db.card.create({ data: { code: `card-${++serial}`, name: `Carte ${serial}`, rarity, metadata } });
  const give = (userId: string, cardId: string, quantity: number) =>
    db.cardInventory.upsert({
      where: { communityId_userId_cardId: { communityId, userId, cardId } },
      create: { communityId, userId, cardId, quantity }, update: { quantity },
    });
  const qty = async (userId: string, cardId: string) =>
    (await db.cardInventory.findUnique({ where: { communityId_userId_cardId: { communityId, userId, cardId } } }))?.quantity ?? 0;
  const stats = (userId: string) => db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } });
  const boosts = (userId: string) => db.cardXpBoost.count({ where: { userId } });
  const gain = async (userId: string, amount: number, reason: "VOTE" | "XP_BET_WON" = "VOTE", sourceId = `src-${++serial}`) => {
    const before = await stats(userId).catch(() => ({ xpTotal: 0, xpBalance: 0, xpLifetime: 0 }));
    await xp.awardXp(userId, communityId, reason, sourceId, amount, { applyStreak: false });
    const after = await stats(userId);
    return { delta: after.xpTotal - before.xpTotal, lifetimeDelta: after.xpLifetime - before.xpLifetime, balanceDelta: after.xpBalance - before.xpBalance };
  };

  it("interrupteur éteint (usages seuls, ou TCG seul) : rien consommé, aucun boost, awardXp inchangé", async () => {
    const u = await makeUser(); const card = await makeCard("COMMON"); await give(u.id, card.id, 3);
    vi.stubEnv("TCG_USAGES_ENABLED", "");
    expect(await svc.consumeCardForXpBoost(u.id, communityId, card.id)).toMatchObject({ ok: false });
    vi.stubEnv("TCG_USAGES_ENABLED", "true"); vi.stubEnv("TCG_ENABLED", "");
    expect(await svc.consumeCardForXpBoost(u.id, communityId, card.id)).toMatchObject({ ok: false });
    expect(await qty(u.id, card.id)).toBe(3);
    expect(await boosts(u.id)).toBe(0);
    // Une ligne de boost existante n'est pas lue quand l'interrupteur est éteint.
    vi.stubEnv("TCG_ENABLED", "true");
    expect(await svc.consumeCardForXpBoost(u.id, communityId, card.id)).toMatchObject({ ok: true });
    vi.stubEnv("TCG_USAGES_ENABLED", "");
    expect(await svc.getActiveXpBoost(u.id, communityId)).toBeNull();
    expect(await gain(u.id, 100)).toMatchObject({ delta: 100 });
  });

  it.each([["COMMON", 5, 1], ["RARE", 10, 3], ["EPIC", 15, 12], ["LEGENDARY", 25, 24]] as const)("un doublon %s donne +%i %% pendant %i h", async (rarity, percent, hours) => {
    const u = await makeUser(); const card = await makeCard(rarity); await give(u.id, card.id, 2);
    const now = new Date("2026-12-20T10:00:00Z");
    const r = await svc.consumeCardForXpBoost(u.id, communityId, card.id, now);
    expect(r).toMatchObject({ ok: true, rarity, percent, copiesLeft: 1 });
    expect(r.ok && r.expiresAt.getTime() - now.getTime()).toBe(hours * HOUR);
    expect(await qty(u.id, card.id)).toBe(1);
    expect(await svc.getActiveXpBoost(u.id, communityId, now)).toMatchObject({ percent, rarity });
  });

  it("la dernière copie est refusée, une carte exclusive, inconnue ou d'un non-membre aussi, sans rien écrire", async () => {
    const u = await makeUser(); const outsider = await makeUser(null);
    const single = await makeCard("RARE"); await give(u.id, single.id, 1);
    const excl = await makeCard("EPIC", { exclusive: true }); await give(u.id, excl.id, 4);
    const other = await makeCard("COMMON"); await give(outsider.id, other.id, 5);
    expect(await svc.consumeCardForXpBoost(u.id, communityId, single.id)).toMatchObject({ ok: false });
    expect(await svc.consumeCardForXpBoost(u.id, communityId, excl.id)).toMatchObject({ ok: false });
    expect(await svc.consumeCardForXpBoost(u.id, communityId, "inconnue")).toMatchObject({ ok: false });
    expect(await svc.consumeCardForXpBoost(u.id, communityId, other.id)).toMatchObject({ ok: false });
    expect(await svc.consumeCardForXpBoost(outsider.id, communityId, other.id)).toMatchObject({ ok: false });
    expect(await qty(u.id, single.id)).toBe(1);
    expect(await qty(u.id, excl.id)).toBe(4);
    expect(await qty(outsider.id, other.id)).toBe(5);
    expect(await db.cardXpBoost.count()).toBe(0);
  });

  it.each(["MYTHIC", "SUMMIT"] as const)("une carte %s ne donne aucun boost d'XP tant que son barème n'est pas fixé : refus sans écriture", async (rarity) => {
    const u = await makeUser(); const card = await makeCard(rarity); await give(u.id, card.id, 3);
    expect(await svc.consumeCardForXpBoost(u.id, communityId, card.id)).toEqual({ ok: false, error: "Cette rareté ne peut pas encore être utilisée pour un boost d'XP." });
    expect(await qty(u.id, card.id)).toBe(3);
    expect(await db.cardXpBoost.count()).toBe(0);
  });

  it("un seul boost actif : ni prolongation ni empilement, et la carte du refus n'est pas consommée", async () => {
    const u = await makeUser(); const a = await makeCard("COMMON"); const b = await makeCard("LEGENDARY");
    await give(u.id, a.id, 3); await give(u.id, b.id, 3);
    const now = new Date("2026-12-20T10:00:00Z");
    expect(await svc.consumeCardForXpBoost(u.id, communityId, a.id, now)).toMatchObject({ ok: true });
    const refused = await svc.consumeCardForXpBoost(u.id, communityId, b.id, new Date(now.getTime() + 10 * 60_000));
    expect(refused).toMatchObject({ ok: false });
    expect(await qty(u.id, b.id)).toBe(3);
    expect(await boosts(u.id)).toBe(1);
  });

  it("plafond de 2 consommations par jour Paris, puis de nouveau possible le lendemain", async () => {
    const u = await makeUser(); const card = await makeCard("COMMON"); await give(u.id, card.id, 10);
    const t0 = new Date("2026-12-20T08:00:00Z"); // 09:00 Paris
    expect(await svc.consumeCardForXpBoost(u.id, communityId, card.id, t0)).toMatchObject({ ok: true });
    expect(await svc.consumeCardForXpBoost(u.id, communityId, card.id, new Date(t0.getTime() + 2 * HOUR))).toMatchObject({ ok: true });
    const third = await svc.consumeCardForXpBoost(u.id, communityId, card.id, new Date(t0.getTime() + 4 * HOUR));
    expect(third).toMatchObject({ ok: false });
    expect(await qty(u.id, card.id)).toBe(8);
    // Lendemain Paris (21/12 00:30 Paris = 20/12 23:30 UTC) : un nouveau jour.
    expect(await svc.consumeCardForXpBoost(u.id, communityId, card.id, new Date("2026-12-20T23:30:00Z"))).toMatchObject({ ok: true });
    // Le jour Paris, pas UTC : 20/12 23:30 UTC est déjà le 21 : un seul boost ce jour-là.
    expect(await db.cardXpBoost.count({ where: { dayKey: "2026-12-21" } })).toBe(1);
  });

  it("expiration : plus aucun bonus après expiresAt, et un nouveau boost devient possible", async () => {
    const u = await makeUser(); const card = await makeCard("COMMON"); await give(u.id, card.id, 3);
    const now = new Date(Date.now() - 2 * HOUR); // boost d'1 h consommé il y a 2 h
    expect(await svc.consumeCardForXpBoost(u.id, communityId, card.id, now)).toMatchObject({ ok: true });
    expect(await svc.getActiveXpBoost(u.id, communityId)).toBeNull();
    expect(await gain(u.id, 100)).toMatchObject({ delta: 100 });
    expect(await svc.consumeCardForXpBoost(u.id, communityId, card.id)).toMatchObject({ ok: true });
  });

  it("awardXp applique le boost au gain, le compte dans xpLifetime et le solde, sans rétroactivité", async () => {
    const u = await makeUser(); const card = await makeCard("EPIC"); await give(u.id, card.id, 2);
    expect(await gain(u.id, 100)).toMatchObject({ delta: 100, lifetimeDelta: 100, balanceDelta: 100 }); // avant : rien
    expect(await svc.consumeCardForXpBoost(u.id, communityId, card.id)).toMatchObject({ ok: true });
    expect(await gain(u.id, 100)).toMatchObject({ delta: 115, lifetimeDelta: 115, balanceDelta: 115 });
    const s = await stats(u.id);
    expect(s.xpTotal).toBe(215); // le gain d'avant n'a pas été réévalué
    expect(await db.xpEvent.count({ where: { userId: u.id } })).toBe(2);
  });

  it("max(C089, carte) sans cumul : Nitro 10 % + carte 5 % = 10 % ; Nitro 10 % + carte 25 % = 25 % ; plafond", async () => {
    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "true");
    const nitro = await makeUser(); const card = await makeCard("COMMON"); await give(nitro.id, card.id, 3);
    await db.boosterSupport.create({ data: { communityId, userId: nitro.id, discordId: `nitro-nitro-${++serial}`, boosting: true, checkedAt: new Date() } });
    expect(await gain(nitro.id, 100)).toMatchObject({ delta: 110 }); // C089 seul
    await svc.consumeCardForXpBoost(nitro.id, communityId, card.id); // 5 %
    expect(await gain(nitro.id, 100)).toMatchObject({ delta: 110 }); // max, pas 115 ni 115,5
    const legend = await makeUser(); const lcard = await makeCard("LEGENDARY"); await give(legend.id, lcard.id, 2);
    await db.boosterSupport.create({ data: { communityId, userId: legend.id, discordId: `nitro-legend-${++serial}`, boosting: true, checkedAt: new Date() } });
    await svc.consumeCardForXpBoost(legend.id, communityId, lcard.id); // 25 %
    expect(await gain(legend.id, 100)).toMatchObject({ delta: 125 }); // pas 135
    // Carte seule, Nitro éteint pour ce membre : carte appliquée.
    const plain = await makeUser(); const rcard = await makeCard("RARE"); await give(plain.id, rcard.id, 2);
    await svc.consumeCardForXpBoost(plain.id, communityId, rcard.id);
    expect(await gain(plain.id, 100)).toMatchObject({ delta: 110 });
  });

  it("décision Maxime : le bonus de carte entre dans xpLifetime exactement comme Nitro (montant boosté, pas le montant de base)", async () => {
    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "true");
    // Membre Nitro seul : +10 % sur 100 de base.
    const nitro = await makeUser();
    await db.boosterSupport.create({ data: { communityId, userId: nitro.id, discordId: `lt-nitro-${++serial}`, boosting: true, checkedAt: new Date() } });
    const nitroGain = await gain(nitro.id, 100);
    expect(nitroGain).toEqual({ delta: 110, lifetimeDelta: 110, balanceDelta: 110 });
    // Membre carte seule, +10 % (Rare) : même assertion, même montant que Nitro.
    const rare = await makeUser(); const rcard = await makeCard("RARE"); await give(rare.id, rcard.id, 2);
    await svc.consumeCardForXpBoost(rare.id, communityId, rcard.id);
    expect(await gain(rare.id, 100)).toEqual(nitroGain);
    // Légendaire +25 % : xpLifetime monte de 125, pas de 100 ; le ledger porte le montant boosté.
    const legend = await makeUser(); const lcard = await makeCard("LEGENDARY"); await give(legend.id, lcard.id, 2);
    await svc.consumeCardForXpBoost(legend.id, communityId, lcard.id);
    expect(await gain(legend.id, 100)).toEqual({ delta: 125, lifetimeDelta: 125, balanceDelta: 125 });
    expect((await stats(legend.id)).xpLifetime).toBe(125);
    expect((await db.xpEvent.findFirstOrThrow({ where: { userId: legend.id } })).amount).toBe(125);
    // max(Nitro, carte) plafonné à 25 % : Nitro + Légendaire = 125 dans xpLifetime (ni 135, ni 110).
    const both = await makeUser(); const bcard = await makeCard("LEGENDARY"); await give(both.id, bcard.id, 2);
    await db.boosterSupport.create({ data: { communityId, userId: both.id, discordId: `lt-both-${++serial}`, boosting: true, checkedAt: new Date() } });
    await svc.consumeCardForXpBoost(both.id, communityId, bcard.id);
    expect(await gain(both.id, 100)).toEqual({ delta: 125, lifetimeDelta: 125, balanceDelta: 125 });
    expect((await stats(both.id)).xpLifetime).toBe(125);
  });

  it("le niveau et le grade franchis grâce au bonus de carte sont calculés sur xpLifetime (didLevelUp, LevelUpEvent, annonce)", async () => {
    const { announceLevelUp } = await import("@/lib/discord-level-up");
    const { levelForXp, rankForLevel } = await import("@/lib/xp");
    // Niveau 4 (Argent) à 450 XP à vie. Base 8 sur 440 : sans bonus 448 (niveau 3), avec Légendaire +25 % 450 (niveau 4).
    const plain = await makeUser();
    await db.communityMemberStats.create({ data: { communityId, userId: plain.id, xpTotal: 440, xpBalance: 440, xpLifetime: 440 } });
    expect(await xp.awardXp(plain.id, communityId, "VOTE", `lv-${++serial}`, 8, { applyStreak: false })).toMatchObject({ awarded: true, leveledUp: false });
    expect((await stats(plain.id)).xpLifetime).toBe(448);
    expect(levelForXp(448)).toBe(3);

    vi.mocked(announceLevelUp).mockClear();
    const u = await makeUser(); const card = await makeCard("LEGENDARY"); await give(u.id, card.id, 2);
    await db.communityMemberStats.create({ data: { communityId, userId: u.id, xpTotal: 440, xpBalance: 440, xpLifetime: 440 } });
    await svc.consumeCardForXpBoost(u.id, communityId, card.id);
    expect(await xp.awardXp(u.id, communityId, "VOTE", `lv-${++serial}`, 8, { applyStreak: false })).toMatchObject({ awarded: true, leveledUp: true });
    const s = await stats(u.id);
    expect(s.xpLifetime).toBe(450);
    expect(levelForXp(s.xpLifetime)).toBe(4);
    expect(rankForLevel(levelForXp(s.xpLifetime)).minLevel).toBe(4);
    expect(await db.levelUpEvent.count({ where: { userId: u.id, level: 4 } })).toBe(1);
    expect(announceLevelUp).toHaveBeenCalledTimes(1);
    expect(vi.mocked(announceLevelUp).mock.calls[0].slice(1)).toEqual([3, 4, communityId]);
  });

  it("XP_BET_WON exclu du boost de carte ; les pénalités et montants nuls ne sont pas touchés", async () => {
    const u = await makeUser(); const card = await makeCard("LEGENDARY"); await give(u.id, card.id, 2);
    await svc.consumeCardForXpBoost(u.id, communityId, card.id);
    expect(await gain(u.id, 100, "XP_BET_WON")).toMatchObject({ delta: 100 });
    expect(await gain(u.id, 100, "VOTE")).toMatchObject({ delta: 125 });
    expect(await gain(u.id, 0, "VOTE")).toMatchObject({ delta: 0 });
  });

  it("un boost est propre à sa communauté et à son membre", async () => {
    const other = await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } });
    const u = await makeUser(); const v = await makeUser();
    await db.membership.create({ data: { communityId: other.id, userId: u.id, status: "ACTIVE" } });
    const card = await makeCard("RARE"); await give(u.id, card.id, 2);
    await svc.consumeCardForXpBoost(u.id, communityId, card.id);
    expect(await svc.getActiveXpBoost(v.id, communityId)).toBeNull();
    expect(await svc.getActiveXpBoost(u.id, other.id)).toBeNull();
    expect(await svc.getActiveXpBoost(u.id, communityId)).toMatchObject({ percent: 10 });
  });

  it("concurrence : 5 consommations simultanées → une seule passe, une seule carte retirée", async () => {
    const u = await makeUser(); const card = await makeCard("RARE"); await give(u.id, card.id, 6);
    const results = await Promise.all(Array.from({ length: 5 }, () => svc.consumeCardForXpBoost(u.id, communityId, card.id)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await boosts(u.id)).toBe(1);
    expect(await qty(u.id, card.id)).toBe(5);
  });

  it("concurrence : un doublon unique et deux cartes différentes simultanées → au plus un boost, jamais sous 1 exemplaire", async () => {
    const u = await makeUser(); const a = await makeCard("COMMON"); const b = await makeCard("RARE");
    await give(u.id, a.id, 2); await give(u.id, b.id, 2);
    const results = await Promise.all([svc.consumeCardForXpBoost(u.id, communityId, a.id), svc.consumeCardForXpBoost(u.id, communityId, b.id)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await qty(u.id, a.id)) + (await qty(u.id, b.id))).toBe(3);
  });
});
