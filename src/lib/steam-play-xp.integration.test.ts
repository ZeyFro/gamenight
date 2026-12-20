import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: process.env.TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL }) : {} };
});
// Aucun appel Steam réel : seul `playtime_forever` est simulé ; aucune annonce Discord.
const steam = vi.hoisted(() => ({ playtime: 1000, calls: 0, priv: false }));
vi.mock("@/lib/steam", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/steam")>()),
  getGamePlaytimeMinutes: vi.fn(async () => {
    steam.calls += 1;
    return steam.priv ? { ok: false as const, reason: "private" as const } : { ok: true as const, minutes: steam.playtime };
  }),
}));
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
vi.mock("@/lib/error-log", () => ({ persistServerError: vi.fn() }));
if (!TEST_DATABASE_URL) console.warn("[steam-play-xp] TEST_DATABASE_URL absente : tests PostgreSQL SKIPPÉS, XP Steam NON validée sur SQL réel.");

const MIN = 60_000;
const STEAM_ID = "76561190000000001";

describe.skipIf(!TEST_DATABASE_URL)("XP gagnée en jouant sur Steam (PostgreSQL isolée)", () => {
  let db: PrismaClient;
  let lib: typeof import("./steam-play-xp");
  let rules: typeof import("./steam-play-xp-rules");
  let communityId: string;
  let userId: string;
  /** Aujourd'hui 06:00 UTC = 07:00 ou 08:00 à Paris, le même jour civil : tous les échantillons restent dans la journée. */
  let base: Date;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    lib = await import("./steam-play-xp");
    rules = await import("./steam-play-xp-rules");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    vi.stubEnv("STEAM_PLAY_XP_ENABLED", "true");
    steam.playtime = 1000; steam.calls = 0; steam.priv = false;
    await db.$executeRawUnsafe('TRUNCATE "SteamPlayDay", "LevelUpEvent", "XpEvent", "Notification", "CommunityMemberStats", "Membership", "User", "Community" CASCADE');
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    communityId = await (await import("@/lib/default-community")).getDefaultCommunityId();
    base = new Date(); base.setUTCHours(6, 0, 0, 0);
    userId = await makeUser("a", { steamPlayXpEnabled: true, steamPublic: true });
  });

  async function makeUser(name: string, data: { steamPlayXpEnabled: boolean; steamPublic: boolean }, steamId = STEAM_ID) {
    const user = await db.user.create({ data: { discordId: `sp-${name}`, discordName: name, steamId64: steamId, ...data } });
    await db.membership.create({ data: { userId: user.id, communityId, status: "ACTIVE" } });
    return user.id;
  }

  /** Un passage du cron à `base + minutes`, le joueur étant en jeu (ou non) ; `playtime_forever` = base 1000 + minutes jouées. */
  async function tick(minutes: number, opts: { game?: { name: string; appid: number } | null; steamId?: string; syncPlaytime?: boolean } = {}) {
    const game = opts.game === undefined ? { name: "Jeu A", appid: 111 } : opts.game;
    if (opts.syncPlaytime !== false) steam.playtime = 1000 + minutes;
    const id = opts.steamId ?? STEAM_ID;
    return lib.recordSteamPlayAndAward([{ id: userId, steamId64: id }], Promise.resolve(new Map([[id, game]])), new Date(base.getTime() + minutes * MIN));
  }
  const gains = () => db.xpEvent.findMany({ where: { reason: "STEAM_PLAY" }, orderBy: { sourceId: "asc" } });
  const stats = () => db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } });
  const days = () => db.steamPlayDay.findMany();

  it("interrupteur d'environnement éteint : aucun appel, aucune écriture, aucun gain", async () => {
    vi.stubEnv("STEAM_PLAY_XP_ENABLED", "false");
    expect((await tick(0)).enabled).toBe(false);
    for (let t = 15; t <= 200; t += 15) await tick(t);
    expect(await days()).toHaveLength(0);
    expect(await gains()).toHaveLength(0);
    expect(steam.calls).toBe(0);
  });

  it("option désactivée ou profil privé : rien n'est écrit", async () => {
    await db.user.update({ where: { id: userId }, data: { steamPlayXpEnabled: false } });
    for (let t = 0; t <= 200; t += 15) await tick(t);
    expect(await days()).toHaveLength(0);
    await db.user.update({ where: { id: userId }, data: { steamPlayXpEnabled: true, steamPublic: false } });
    for (let t = 0; t <= 200; t += 15) await tick(t);
    expect(await days()).toHaveLength(0);
    expect(await gains()).toHaveLength(0);
  });

  it("R06 : sans Membership ACTIVE, un joueur n'est jamais compté (R01) : ni ligne de jour, ni gain", async () => {
    await db.membership.updateMany({ where: { userId }, data: { status: "REMOVED" } });
    const r = await tick(0);
    for (let t = 15; t <= 200; t += 15) await tick(t);
    expect(r.eligible).toBe(0);
    expect(await days()).toHaveLength(0);
    expect(await gains()).toHaveLength(0);
  });

  it("une heure complète rapporte 20 XP (xpTotal, xpBalance, xpLifetime) et un rejeu du cron ne double rien", async () => {
    for (let t = 0; t <= 60; t += 15) await tick(t);
    expect(await gains()).toHaveLength(0); // heure atteinte, recoupement au passage suivant
    await tick(75);
    const paid = await gains();
    expect(paid.map((g) => [g.sourceId.endsWith(":h1"), g.amount])).toEqual([[true, 20]]);
    const s = await stats();
    expect([s.xpTotal, s.xpBalance, s.xpLifetime]).toEqual([20, 20, 20]);
    // rejeu : même instant, puis passages suivants jusqu'à l'heure 2 non atteinte
    await tick(75); await tick(75);
    expect(await gains()).toHaveLength(1);
    expect((await stats()).xpLifetime).toBe(20);
  });

  it("3 h à 20 XP puis 10 XP, plafond de continuité de 4 h : 70 XP, niveau 2 annoncé une seule fois", async () => {
    for (let t = 0; t <= 400; t += 15) await tick(t);
    const paid = await gains();
    expect(paid.map((g) => g.amount).sort((a, b) => b - a)).toEqual([20, 20, 20, 10]);
    expect(paid.map((g) => g.sourceId.split(":h")[1]).sort()).toEqual(["1", "2", "3", "4"]);
    const s = await stats();
    expect(s.xpLifetime).toBe(70);
    expect((await days())[0].minutes).toBe(rules.STEAM_PLAY_CONTINUITY_CAP_MIN);
    const levels = await db.levelUpEvent.findMany({ where: { userId } });
    expect(levels.map((l) => l.level)).toEqual([2]); // 70 XP à vie : niveau 2 (50 XP), niveau 3 à 200
  });

  it("Steam n'a rien enregistré (playtime_forever inchangé) : rien n'est payé", async () => {
    for (let t = 0; t <= 200; t += 15) await tick(t, { syncPlaytime: false });
    expect(await gains()).toHaveLength(0);
  });

  it("profil Steam sans détails (playtime illisible) : rien n'est payé", async () => {
    steam.priv = true;
    for (let t = 0; t <= 200; t += 15) await tick(t);
    expect(await gains()).toHaveLength(0);
  });

  it("cron manqué (écart de 30 min) : crédit de 20 min ; pause nocturne (6 h) : 0 et continuité remise à zéro", async () => {
    await tick(0); await tick(15);
    await tick(45); // écart de 30 min
    let row = (await days())[0];
    expect(row.minutes).toBe(15 + rules.STEAM_PLAY_MAX_CREDIT_MIN);
    await tick(45 + 6 * 60); // nuit : 6 h plus tard, même jeu resté ouvert
    row = (await days())[0];
    expect(row.minutes).toBe(15 + rules.STEAM_PLAY_MAX_CREDIT_MIN);
    expect(row.streakStartedAt?.getTime()).toBe(base.getTime() + (45 + 6 * 60) * MIN);
  });

  it("changer de jeu remet la continuité à zéro", async () => {
    await tick(0); await tick(15);
    await tick(30, { game: { name: "Jeu B", appid: 222 } });
    const row = (await days())[0];
    expect(row.minutes).toBe(15);
    expect(row.lastGame).toBe("Jeu B");
  });

  it("plus en jeu : la continuité s'arrête, aucune ligne n'est créée si le joueur n'a jamais joué", async () => {
    await tick(0, { game: null });
    expect(await days()).toHaveLength(0);
    await tick(15); await tick(30, { game: null });
    const row = (await days())[0];
    expect(row.lastGame).toBeNull();
    expect(row.streakStartedAt).toBeNull();
  });

  it("filet glissant : au plus 8 gains STEAM_PLAY (6 heures + 2 parties) par 24 h dans le ledger", async () => {
    for (let k = 1; k <= 8; k += 1) await db.xpEvent.create({ data: { communityId, userId, reason: "STEAM_PLAY", sourceId: `ancien:h${k}`, amount: 10 } });
    for (let t = 0; t <= 100; t += 15) await tick(t);
    expect(await gains()).toHaveLength(8);
    expect((await days())[0].paidHours).toBe(1); // l'heure est close même refusée : pas de reprise infinie
  });

  it("isolation : le compteur vit dans la communauté par défaut, une autre communauté n'est jamais touchée", async () => {
    const other = await db.community.create({ data: { name: "Autre", slug: "autre", discordGuildId: "g-other" } as never });
    await db.membership.create({ data: { userId, communityId: other.id, status: "ACTIVE" } });
    await db.steamPlayDay.create({ data: { communityId: other.id, userId, dayKey: "x", minutes: 7 } });
    for (let t = 0; t <= 100; t += 15) await tick(t);
    const rows = await days();
    expect(rows.filter((r) => r.communityId === communityId)).toHaveLength(1);
    const foreign = rows.find((r) => r.communityId === other.id)!;
    expect([foreign.dayKey, foreign.minutes]).toEqual(["x", 7]);
    expect(await db.xpEvent.count({ where: { communityId: other.id } })).toBe(0);
    expect(await db.xpEvent.count({ where: { reason: "STEAM_PLAY", communityId } })).toBeGreaterThan(0);
  });

  it("un joueur absent de la réponse Steam n'est jamais traité comme « plus en jeu »", async () => {
    await tick(0); await tick(15);
    await lib.recordSteamPlayAndAward([{ id: userId, steamId64: STEAM_ID }], Promise.resolve(new Map()), new Date(base.getTime() + 30 * MIN));
    expect((await days())[0].lastGame).toBe("Jeu A");
  });

  it("purge des compteurs de plus de 30 jours", async () => {
    await db.steamPlayDay.create({ data: { communityId, userId, dayKey: "2000-01-01" } });
    await tick(0); await tick(15);
    expect(await lib.purgeSteamPlayDays()).toBe(1);
    expect(await days()).toHaveLength(1);
  });

  describe("R02 — partie détectée", () => {
    const optIn = { steamPlayXpEnabled: true, steamPublic: true };
    const G = { name: "Jeu A", appid: 111 };
    const ID_B = "76561190000000002";
    const ID_C = "76561190000000003";
    let userB: string;
    beforeEach(async () => { userB = await makeUser("b", optIn, ID_B); });

    const pass = (minutes: number, entries: Array<[{ id: string; steamId64: string }, { name: string; appid: number } | null]>) => {
      steam.playtime = 1000 + minutes;
      return lib.recordSteamPlayAndAward(entries.map(([u]) => u), Promise.resolve(new Map(entries.map(([u, g]) => [u.steamId64, g]))), new Date(base.getTime() + minutes * MIN));
    };
    const A = () => ({ id: userId, steamId64: STEAM_ID });
    const B = () => ({ id: userB, steamId64: ID_B });
    const parties = () => db.xpEvent.findMany({ where: { reason: "STEAM_PLAY", sourceId: { startsWith: "party:" } }, orderBy: { userId: "asc" } });

    it("2 potes sur le même jeu : chacun reçoit le bonus une fois, rejeu sans double crédit, xpLifetime = xpTotal = xpBalance", async () => {
      const r = await pass(0, [[A(), G], [B(), G]]);
      expect([r.parties, r.partyBonusPaid]).toEqual([1, 2]);
      await pass(0, [[A(), G], [B(), G]]); await pass(15, [[A(), G], [B(), G]]);
      const rows = await parties();
      expect(rows).toHaveLength(2);
      expect(rows.every((g) => g.amount === rules.XP_STEAM_PARTY_BONUS && g.communityId === communityId)).toBe(true);
      const s = await stats();
      expect([s.xpTotal, s.xpBalance, s.xpLifetime]).toEqual([10, 10, 10]);
    });

    it("un seul joueur, ou deux jeux différents : aucune partie", async () => {
      expect((await pass(0, [[A(), G], [B(), null]])).parties).toBe(0);
      expect((await pass(15, [[A(), G], [B(), { name: "Jeu B", appid: 222 }]])).parties).toBe(0);
      expect(await parties()).toHaveLength(0);
    });

    it("joueur sans option ou profil privé : jamais compté, jamais déduit", async () => {
      await db.user.update({ where: { id: userB }, data: { steamPlayXpEnabled: false } });
      expect((await pass(0, [[A(), G], [B(), G]])).parties).toBe(0);
      await db.user.update({ where: { id: userB }, data: { steamPlayXpEnabled: true, steamPublic: false } });
      expect((await pass(15, [[A(), G], [B(), G]])).parties).toBe(0);
      expect(await parties()).toHaveLength(0);
    });

    it("R06 : un non-consentant ne fait pas passer un joueur seul en partie, et n'est ni payé ni suivi, même à 3 sur le même jeu", async () => {
      const userC = await makeUser("c", { steamPlayXpEnabled: false, steamPublic: true }, ID_C);
      const userD = await makeUser("d", { steamPlayXpEnabled: true, steamPublic: false }, "76561190000000004");
      const C = { id: userC, steamId64: ID_C };
      const D = { id: userD, steamId64: "76561190000000004" };
      const r = await pass(0, [[A(), G], [C, G], [D, G]]);
      await pass(15, [[A(), G], [C, G], [D, G]]);
      expect([r.eligible, r.parties, r.partyBonusPaid]).toEqual([1, 0, 0]);
      expect(await parties()).toHaveLength(0);
      expect(await db.steamPlayDay.count({ where: { userId: { in: [userC, userD] } } })).toBe(0);
      expect(await db.xpEvent.count({ where: { userId: { in: [userC, userD] } } })).toBe(0);
      // Avec un 2e consentant, seuls les deux consentants forment la partie.
      const both = await pass(30, [[A(), G], [B(), G], [C, G], [D, G]]);
      expect([both.parties, both.partyBonusPaid]).toEqual([1, 2]);
      expect((await parties()).map((e) => e.userId).sort()).toEqual([userId, userB].sort());
    });

    it("un joueur sans Membership ACTIVE ne fait pas une partie (même communauté seulement)", async () => {
      await db.membership.updateMany({ where: { userId: userB }, data: { status: "REMOVED" } });
      expect((await pass(0, [[A(), G], [B(), G]])).parties).toBe(0);
      expect(await parties()).toHaveLength(0);
    });

    it("plafond : au plus 2 parties par joueur et par jour", async () => {
      const userC = await makeUser("c", optIn, ID_C);
      const C = { id: userC, steamId64: ID_C };
      await pass(0, [[A(), G], [B(), G]]);
      await pass(15, [[A(), { name: "Jeu B", appid: 222 }], [B(), { name: "Jeu B", appid: 222 }]]);
      await pass(30, [[A(), { name: "Jeu C", appid: 333 }], [B(), { name: "Jeu C", appid: 333 }], [C, { name: "Jeu C", appid: 333 }]]);
      const rows = await parties();
      expect(rows.filter((g) => g.userId === userId)).toHaveLength(rules.STEAM_PARTY_MAX_PER_DAY);
      expect(rows.filter((g) => g.userId === userB)).toHaveLength(rules.STEAM_PARTY_MAX_PER_DAY);
      expect(rows.filter((g) => g.userId === userC)).toHaveLength(1); // C n'a pas atteint son plafond
    });

    it("s'ajoute à l'XP de jeu sans la remplacer et sans toucher à l'heure payée", async () => {
      for (let t = 0; t <= 75; t += 15) await pass(t, [[A(), G], [B(), G]]);
      expect((await gains()).filter((g) => g.sourceId.includes(":h"))).toHaveLength(2); // 1 heure chacun
      expect(await parties()).toHaveLength(2);
      expect((await stats()).xpLifetime).toBe(30);
    });

    it("interrupteur éteint : aucune partie, aucune écriture", async () => {
      vi.stubEnv("STEAM_PLAY_XP_ENABLED", "false");
      expect((await pass(0, [[A(), G], [B(), G]])).enabled).toBe(false);
      expect(await parties()).toHaveLength(0);
      expect(await db.xpEvent.count()).toBe(0);
    });

    it("isolation : une autre communauté n'est jamais créditée ni lue", async () => {
      const other = await db.community.create({ data: { name: "Autre", slug: "autre", discordGuildId: "g-other" } as never });
      await db.membership.create({ data: { userId, communityId: other.id, status: "ACTIVE" } });
      await db.membership.create({ data: { userId: userB, communityId: other.id, status: "ACTIVE" } });
      await pass(0, [[A(), G], [B(), G]]);
      expect(await db.xpEvent.count({ where: { communityId: other.id } })).toBe(0);
      expect(await db.xpEvent.count({ where: { communityId, sourceId: { startsWith: "party:" } } })).toBe(2);
    });
  });
});
