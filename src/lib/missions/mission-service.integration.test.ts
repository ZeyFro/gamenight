import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[missions-service] Postgres local absent : intégrations SKIPPÉES.");

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe.skipIf(!TEST_DATABASE_URL)("missions : génération paresseuse (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./mission-service");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  const MONDAY = new Date("2026-12-21T09:00:00Z");
  const opts = (seed = 7, tcgUsable = true) => ({ tcgUsable, rng: seeded(seed) });

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./mission-service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    vi.stubEnv("MISSIONS_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("STEAM_PLAY_XP_ENABLED", "true");
    await db.$executeRawUnsafe('TRUNCATE "CardInventory", "Card", "FragmentBalance", "Friendship", "MissionAssignment", "CommunityMemberStats", "XpEvent", "Membership", "Community", "User" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "mission-svc", discordName: "Joueur", steamId64: "76561198000000001", steamPlayXpEnabled: true } })).id;
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
    await giveDuplicates(communityId, userId);
  }, 30_000);

  /** Donne des doublons (une carte en 5 exemplaires = 4 recyclables) : sans eux, un seul « TCG sans doublon » a moins de 3 missions du jour. */
  async function giveDuplicates(cid = communityId, uid = userId, quantity = 5) {
    const card = await db.card.upsert({ where: { code: "test-dup" }, update: {}, create: { code: "test-dup", name: "Carte test", rarity: "COMMON" } });
    await db.cardInventory.upsert({
      where: { communityId_userId_cardId: { communityId: cid, userId: uid, cardId: card.id } },
      update: { quantity }, create: { communityId: cid, userId: uid, cardId: card.id, quantity },
    });
  }

  it("crée 3 missions du jour et 3 de la semaine, séparées par portée", async () => {
    const res = await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts());
    expect(res).toEqual({ ok: true, created: 6 });
    const current = await svc.getCurrentMissions(userId, communityId, MONDAY, opts(99));
    expect(current.ok).toBe(true);
    if (!current.ok) return;
    expect(current.dailyPeriodKey).toBe("2026-12-21");
    expect(current.weeklyPeriodKey).toBe("2026-W52");
    expect(current.daily).toHaveLength(3);
    expect(current.weekly).toHaveLength(3);
    expect(current.daily.map(m => m.slot)).toEqual([0, 1, 2]);
    for (const m of [...current.daily, ...current.weekly]) expect(m).toMatchObject({ progress: 0, percent: 0, status: "ACTIVE" });
    expect(await db.missionAssignment.count({ where: { scope: "DAILY" } })).toBe(3);
    expect(await db.missionAssignment.count({ where: { scope: "WEEKLY" } })).toBe(3);
  });

  it("idempotent : un rejeu (même avec un autre tirage) ne change rien", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    const before = await db.missionAssignment.findMany({ orderBy: [{ scope: "asc" }, { slot: "asc" }] });
    expect(await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(2))).toEqual({ ok: true, created: 0 });
    const after = await db.missionAssignment.findMany({ orderBy: [{ scope: "asc" }, { slot: "asc" }] });
    expect(after).toEqual(before);
  });

  it("appels concurrents : une seule génération, aucun doublon de type", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(i + 1))));
    expect(results.every(r => r.ok)).toBe(true);
    expect(results.reduce((n, r) => n + (r.ok ? r.created : 0), 0)).toBe(6);
    for (const scope of ["DAILY", "WEEKLY"] as const) {
      const rows = await db.missionAssignment.findMany({ where: { scope } });
      expect(rows).toHaveLength(3);
      expect(new Set(rows.map(r => r.missionType)).size).toBe(3);
    }
  });

  it("jour et semaine séparés : le lendemain crée un nouveau jour, la même semaine reste intacte", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    const weekly = await db.missionAssignment.findMany({ where: { scope: "WEEKLY" } });
    const tuesday = new Date("2026-12-22T09:00:00Z");
    expect(await svc.ensureMissionsForUser(userId, communityId, tuesday, opts(2))).toEqual({ ok: true, created: 3 });
    expect(await db.missionAssignment.findMany({ where: { scope: "WEEKLY" } })).toEqual(weekly);
    expect(await db.missionAssignment.count({ where: { scope: "DAILY" } })).toBe(6);
  });

  it("aucune punition : nouvelle période = nouvelles missions, anciennes intactes (même non terminées)", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    const first = await db.missionAssignment.findMany({ where: { scope: "DAILY" }, orderBy: { slot: "asc" } });
    await db.missionAssignment.update({ where: { id: first[0].id }, data: { progress: 1, status: "COMPLETED", completedAt: MONDAY } });
    await db.communityMemberStats.create({ data: { communityId, userId, xpBalance: 500, xpLifetime: 900 } });
    const snapshot = async () => ({ stats: await db.communityMemberStats.findMany(), events: await db.xpEvent.count() });
    const xpBefore = await snapshot();
    const nextWeek = new Date("2026-12-28T09:00:00Z");
    expect(await svc.ensureMissionsForUser(userId, communityId, nextWeek, opts(3))).toEqual({ ok: true, created: 6 });
    const old = await db.missionAssignment.findMany({ where: { periodKey: "2026-12-21" }, orderBy: { slot: "asc" } });
    expect(old.map(r => ({ status: r.status, progress: r.progress }))).toEqual([
      { status: "COMPLETED", progress: 1 }, { status: "ACTIVE", progress: 0 }, { status: "ACTIVE", progress: 0 },
    ]);
    expect(await db.missionAssignment.count()).toBe(12);
    expect(await snapshot()).toEqual(xpBefore);
    const current = await svc.getCurrentMissions(userId, communityId, nextWeek, opts(4));
    expect(current.ok && current.daily.every(m => m.status === "ACTIVE")).toBe(true);
  });

  it("une mission terminée n'est pas régénérée dans la même période (pas de reroll)", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    await db.missionAssignment.updateMany({ where: { scope: "DAILY" }, data: { progress: 1, status: "COMPLETED" } });
    expect(await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(5))).toEqual({ ok: true, created: 0 });
    expect(await db.missionAssignment.count({ where: { scope: "DAILY", status: "COMPLETED" } })).toBe(3);
  });

  it("cartes éteintes, sans Steam partagé ni jeu à voter : 3 missions du jour quand même ; la semaine ne change pas", async () => {
    await db.user.update({ where: { id: userId }, data: { steamPlayXpEnabled: false } });
    for (const n of [1, 2]) {
      const game = await db.game.create({ data: { name: `Bibliothèque ${n}`, source: "IGDB", igdbId: 9000 + n, minPlayers: 2, addedById: userId } });
      await db.userGame.create({ data: { userId, gameId: game.id, owned: true } });
    }
    expect(await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1, false))).toEqual({ ok: true, created: 5 });
    const rows = await db.missionAssignment.findMany();
    expect(rows.map(r => `${r.scope}:${r.missionType}`).sort()).toEqual([
      "DAILY:AVAILABILITY_SET", "DAILY:TIERLIST_RANKED", "DAILY:WISHLIST_PROPOSED", "WEEKLY:SESSION_VALIDATED", "WEEKLY:WISHLIST_PROPOSED",
    ]);
    await db.game.deleteMany();
  });

  it("missions du jour : jamais « soirée validée » ni « partie avec des potes » (30 joueurs-jours, Steam + TCG)", async () => {
    for (let seed = 1; seed <= 30; seed++) {
      await db.missionAssignment.deleteMany();
      await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(seed));
      const daily = (await db.missionAssignment.findMany({ where: { scope: "DAILY" } })).map(r => r.missionType).sort();
      expect(daily).toEqual(["BOOSTER_OPENED", "CARD_RECYCLED", "STEAM_PLAY_MINUTES"]);
    }
  });

  it("contexte : Steam partagé exige aussi l'interrupteur XP Steam (STEAM_PLAY_XP_ENABLED)", async () => {
    vi.stubEnv("STEAM_PLAY_XP_ENABLED", "");
    for (let seed = 1; seed <= 20; seed++) {
      await db.missionAssignment.deleteMany();
      await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(seed));
      expect((await db.missionAssignment.findMany()).some(r => r.missionType.startsWith("STEAM_"))).toBe(false);
    }
  });

  it("contexte : recyclage seulement avec assez de doublons (cible minimale), sinon jamais tiré", async () => {
    await db.cardInventory.updateMany({ data: { quantity: 2 } }); // 1 doublon < cible minimale du jour (2)
    for (let seed = 1; seed <= 20; seed++) {
      await db.missionAssignment.deleteMany();
      await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(seed));
      expect((await db.missionAssignment.findMany({ where: { scope: "DAILY" } })).map(r => r.missionType)).not.toContain("CARD_RECYCLED");
      expect((await db.missionAssignment.findMany({ where: { scope: "WEEKLY" } })).map(r => r.missionType)).not.toContain("CARD_RECYCLED");
    }
    await db.cardInventory.updateMany({ data: { quantity: 3 } }); // 2 doublons : ok en jour, pas en semaine (6)
    let weeklyRecycled = false;
    for (let seed = 1; seed <= 20; seed++) {
      await db.missionAssignment.deleteMany();
      await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(seed));
      expect((await db.missionAssignment.findMany({ where: { scope: "DAILY" } })).map(r => r.missionType)).toContain("CARD_RECYCLED");
      weeklyRecycled ||= (await db.missionAssignment.findMany({ where: { scope: "WEEKLY" } })).some(r => r.missionType === "CARD_RECYCLED");
    }
    expect(weeklyRecycled).toBe(false);
  });

  async function weeklyTypes(runs = 40): Promise<Set<string>> {
    const seen = new Set<string>();
    for (let seed = 1; seed <= runs; seed++) {
      await db.missionAssignment.deleteMany();
      await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(seed));
      for (const r of await db.missionAssignment.findMany({ where: { scope: "WEEKLY" } })) seen.add(r.missionType);
    }
    return seen;
  }

  it("contexte : fabrication seulement avec le coût dans une rareté où une carte active non exclusive MANQUE (possédée en un exemplaire = pas manquante)", async () => {
    expect((await weeklyTypes()).has("CARD_CRAFTED")).toBe(false); // aucun fragment
    await db.fragmentBalance.create({ data: { communityId, userId, rarity: "COMMON", amount: 10 } });
    expect((await weeklyTypes()).has("CARD_CRAFTED")).toBe(false); // seule carte du catalogue déjà possédée
    const missing = await db.card.create({ data: { code: "test-manquante", name: "Manquante", rarity: "COMMON", setCode: "jeu-b" } });
    expect((await weeklyTypes()).has("CARD_CRAFTED")).toBe(true);
    await db.fragmentBalance.updateMany({ data: { amount: 9 } });
    expect((await weeklyTypes()).has("CARD_CRAFTED")).toBe(false); // coût non atteint
    await db.fragmentBalance.updateMany({ data: { amount: 10 } });
    for (const data of [{ active: false }, { metadata: { exclusive: true } }, { rarity: "RARE" as const }, { rarity: "MYTHIC" as const }]) {
      await db.card.update({ where: { id: missing.id }, data });
      expect((await weeklyTypes()).has("CARD_CRAFTED"), JSON.stringify(data)).toBe(false);
      await db.card.update({ where: { id: missing.id }, data: { active: true, metadata: {}, rarity: "COMMON" } });
    }
    const inventory = { communityId, userId, cardId: missing.id };
    await db.cardInventory.create({ data: { ...inventory, quantity: 1 } });
    expect((await weeklyTypes()).has("CARD_CRAFTED")).toBe(false); // possédée en un seul exemplaire
    await db.cardInventory.update({ where: { communityId_userId_cardId: inventory }, data: { quantity: 0 } });
    expect((await weeklyTypes()).has("CARD_CRAFTED")).toBe(true); // une ligne à 0 est manquante
    await db.cardInventory.delete({ where: { communityId_userId_cardId: inventory } });
    await db.cardInventory.create({ data: { ...inventory, communityId: otherCommunityId, quantity: 1 } });
    expect((await weeklyTypes()).has("CARD_CRAFTED")).toBe(true); // possédée ailleurs ne compte pas ici
  }, 60_000);

  it("contexte : échange seulement avec un ami ACCEPTED membre actif de la communauté ET un doublon échangeable, échanges ouverts", async () => {
    for (const name of ["CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED"]) vi.stubEnv(name, "true");
    expect((await weeklyTypes()).has("CARD_TRADED")).toBe(false); // doublons mais aucun ami
    const friend = await db.user.create({ data: { discordId: "mission-friend", discordName: "Ami" } });
    const pairKey = [userId, friend.id].sort().join(":");
    const friendship = await db.friendship.create({ data: { requesterId: userId, addresseeId: friend.id, pairKey, status: "PENDING" } });
    await db.membership.create({ data: { communityId, userId: friend.id, status: "ACTIVE" } });
    expect((await weeklyTypes()).has("CARD_TRADED")).toBe(false); // demande en attente
    await db.friendship.update({ where: { id: friendship.id }, data: { status: "ACCEPTED" } });
    expect((await weeklyTypes()).has("CARD_TRADED")).toBe(true);
    vi.stubEnv("CARD_TRADES_ENABLED", "");
    expect((await weeklyTypes()).has("CARD_TRADED")).toBe(false); // échanges fermés : mission impossible
    vi.stubEnv("CARD_TRADES_ENABLED", "true");
    await db.membership.update({ where: { communityId_userId: { communityId, userId: friend.id } }, data: { status: "REMOVED" } });
    expect((await weeklyTypes()).has("CARD_TRADED")).toBe(false); // l'ami a quitté la communauté
    await db.membership.update({ where: { communityId_userId: { communityId, userId: friend.id } }, data: { status: "ACTIVE" } });
    await db.cardInventory.updateMany({ data: { quantity: 1 } });
    expect((await weeklyTypes()).has("CARD_TRADED")).toBe(false); // plus de doublon
  }, 60_000);

  it("mission d'échange tirée avant la fermeture des échanges : mise de côté, les coffres restent ouvrables", async () => {
    const weekKey = "2026-W52";
    const rows = ["SESSION_VALIDATED", "WISHLIST_PROPOSED", "CARD_TRADED"].map((missionType, slot) => ({
      communityId, userId, scope: "WEEKLY" as const, periodKey: weekKey, slot, missionType, target: 1,
      ...(missionType === "CARD_TRADED" ? {} : { progress: 1, status: "COMPLETED" as const, completedAt: MONDAY }),
    }));
    await db.missionAssignment.createMany({ data: rows });
    for (const name of ["CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED"]) vi.stubEnv(name, "true");
    const open = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(open.ok && open.weekly.map(m => m.missionType)).toContain("CARD_TRADED"); // échanges ouverts : affichée
    vi.stubEnv("CARD_TRADES_ENABLED", "");
    const closed = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    expect(closed.ok && closed.weekly.map(m => m.missionType)).toEqual(["SESSION_VALIDATED", "WISHLIST_PROPOSED"]);
    expect(await svc.claimWeeklyChest(userId, communityId, MONDAY, opts())).toMatchObject({ ok: true, credited: 2 });
    expect(await db.missionAssignment.count({ where: { scope: "WEEKLY" } })).toBe(3); // jamais effacée
  }, 60_000);

  it("interrupteur MISSIONS_ENABLED éteint : ensure et getCurrentMissions refusent en français, sans aucune écriture", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "");
    expect(await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts())).toEqual({ ok: false, error: "Les missions ne sont pas encore ouvertes." });
    expect(await svc.getCurrentMissions(userId, communityId, MONDAY, opts())).toEqual({ ok: false, error: "Les missions ne sont pas encore ouvertes." });
    expect(await db.missionAssignment.count()).toBe(0);
  });

  it("confidentialité : Steam lié mais réglage éteint = aucune mission Steam", async () => {
    await db.user.update({ where: { id: userId }, data: { steamPlayXpEnabled: false } });
    for (let seed = 1; seed <= 20; seed++) {
      await db.missionAssignment.deleteMany();
      await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(seed, true));
      const types = (await db.missionAssignment.findMany()).map(r => r.missionType);
      expect(types.some(t => t.startsWith("STEAM_"))).toBe(false);
    }
  });

  it("non-membre : refus propre sans écriture", async () => {
    const stranger = await db.user.create({ data: { discordId: "mission-x", discordName: "Inconnu" } });
    const res = await svc.ensureMissionsForUser(stranger.id, communityId, MONDAY, opts());
    expect(res.ok).toBe(false);
    expect(await svc.getCurrentMissions(stranger.id, communityId, MONDAY, opts())).toMatchObject({ ok: false });
    await db.membership.update({ where: { communityId_userId: { communityId, userId } }, data: { status: "REMOVED" } });
    expect((await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts())).ok).toBe(false);
    expect(await db.missionAssignment.count()).toBe(0);
  });

  it("utilisateur inconnu : refus propre", async () => {
    expect((await svc.ensureMissionsForUser("inexistant", communityId, MONDAY, opts())).ok).toBe(false);
  });

  it("isolation par communauté : missions distinctes, lecture limitée à la communauté demandée", async () => {
    await db.membership.create({ data: { communityId: otherCommunityId, userId, status: "ACTIVE" } });
    await giveDuplicates(otherCommunityId);
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    expect(await db.missionAssignment.count({ where: { communityId: otherCommunityId } })).toBe(0);
    await svc.ensureMissionsForUser(userId, otherCommunityId, MONDAY, opts(2));
    expect(await db.missionAssignment.count({ where: { communityId } })).toBe(6);
    expect(await db.missionAssignment.count({ where: { communityId: otherCommunityId } })).toBe(6);
    const current = await svc.getCurrentMissions(userId, otherCommunityId, MONDAY, opts());
    expect(current.ok && current.daily.length + current.weekly.length).toBe(6);
  });

  it("libellés français via plural", async () => {
    await svc.ensureMissionsForUser(userId, communityId, MONDAY, opts(1));
    const current = await svc.getCurrentMissions(userId, communityId, MONDAY, opts());
    if (!current.ok) throw new Error("attendu ok");
    for (const m of [...current.daily, ...current.weekly]) expect(m.label).toMatch(new RegExp(`${m.target} `));
  });
});
