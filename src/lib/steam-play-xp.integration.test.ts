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

  });

  describe("plusieurs communautés (bug prod R01/R02/E05)", () => {
    const ID_B = "76561190000000002";
    const G = { name: "Jeu A", appid: 111 };
    let tower: string;
    const makeCommunity = async (slug: string) =>
      (await db.community.create({ data: { name: slug, slug, discordGuildId: `g-${slug}`, status: "ACTIVE" } as never })).id;
    const join = (user: string, community: string) => db.membership.create({ data: { userId: user, communityId: community, status: "ACTIVE" } });
    const gainsIn = (community: string, user = userId) =>
      db.xpEvent.findMany({ where: { communityId: community, userId: user, reason: "STEAM_PLAY" }, orderBy: { sourceId: "asc" } });
    const lifetime = async (community: string, user = userId) =>
      (await db.communityMemberStats.findUnique({ where: { communityId_userId: { communityId: community, userId: user } } }))?.xpLifetime ?? 0;
    const play = async (from: number, to: number) => { for (let t = from; t <= to; t += 15) await tick(t); };
    beforeEach(async () => { tower = await makeCommunity("the-tower"); await join(userId, tower); });

    it("absent de la communauté par défaut, membre d'une autre : compté et payé dans celle-ci", async () => {
      await db.membership.deleteMany({ where: { userId, communityId } });
      const first = await tick(0);
      expect([first.eligible, first.sampled]).toEqual([1, 1]);
      await play(15, 75);
      expect((await gainsIn(tower)).map((g) => g.amount)).toEqual([20]);
      expect(await lifetime(tower)).toBe(20);
      expect(await gainsIn(communityId)).toHaveLength(0);
      expect(await db.steamPlayDay.count({ where: { communityId } })).toBe(0);
    });

    it("membre de deux communautés : plafond et heures payées dans chacune, jamais deux fois dans la même, sans appel Steam en plus", async () => {
      await db.membership.deleteMany({ where: { userId, communityId: tower } });
      await play(0, 400);
      const callsAlone = steam.calls;
      await db.$executeRawUnsafe('TRUNCATE "SteamPlayDay", "LevelUpEvent", "XpEvent", "Notification", "CommunityMemberStats" CASCADE');
      await join(userId, tower);
      steam.calls = 0;
      await play(0, 400);
      expect(steam.calls).toBe(callsAlone);
      await tick(400); await tick(400); // rejeu du cron
      for (const community of [communityId, tower]) {
        expect((await gainsIn(community)).map((g) => g.sourceId.split(":h")[1])).toEqual(["1", "2", "3", "4"]);
        expect(await lifetime(community)).toBe(70);
      }
    });

    it("transition : les heures et parties déjà au registre de la communauté par défaut ne sont pas repayées, l'autre a les siennes", async () => {
      const userB = await makeUser("b", { steamPlayXpEnabled: true, steamPublic: true }, ID_B);
      await join(userB, tower);
      const day = rules.steamPlayDayKey(base);
      // Gains écrits par l'ancien code (clés inchangées) ; paidHours en retard, comme après un arrêt entre le gain et sa clôture.
      for (const sourceId of [`${day}:h1`, rules.partySourceId(day, 111)]) {
        await db.xpEvent.create({ data: { communityId, userId, reason: "STEAM_PLAY", sourceId, amount: 10 } });
      }
      for (let t = 0; t <= 75; t += 15) {
        steam.playtime = 1000 + t;
        await lib.recordSteamPlayAndAward([{ id: userId, steamId64: STEAM_ID }, { id: userB, steamId64: ID_B }],
          Promise.resolve(new Map([[STEAM_ID, G], [ID_B, G]])), new Date(base.getTime() + t * MIN));
      }
      expect((await gainsIn(communityId)).map((g) => g.sourceId)).toEqual([`${day}:h1`, rules.partySourceId(day, 111)]);
      expect((await gainsIn(tower)).map((g) => g.sourceId)).toEqual([`${day}:h1`, rules.partySourceId(day, 111)]);
      expect((await gainsIn(tower)).map((g) => g.amount)).toEqual([20, 10]);
    });

    it("communauté inactive ou adhésion retirée : rien n'y est compté", async () => {
      const gone = await makeCommunity("partie");
      await join(userId, gone);
      await db.community.update({ where: { id: gone }, data: { status: "LEFT" } });
      await db.membership.update({ where: { communityId_userId: { communityId, userId } }, data: { status: "REMOVED" } });
      await play(0, 100);
      expect(await gainsIn(tower)).toHaveLength(1);
      for (const community of [communityId, gone]) {
        expect(await gainsIn(community)).toHaveLength(0);
        expect(await db.steamPlayDay.count({ where: { communityId: community } })).toBe(0);
      }
      await db.community.update({ where: { id: tower }, data: { status: "LEFT" } });
      expect((await tick(115)).eligible).toBe(0);
    });

    it("parties détectées dans chaque communauté, seulement entre ses membres", async () => {
      const userB = await makeUser("b", { steamPlayXpEnabled: true, steamPublic: true }, ID_B);
      await db.membership.deleteMany({ where: { userId: userB } });
      await join(userB, tower);
      const both = (t: number) => lib.recordSteamPlayAndAward([{ id: userId, steamId64: STEAM_ID }, { id: userB, steamId64: ID_B }],
        Promise.resolve(new Map([[STEAM_ID, G], [ID_B, G]])), new Date(base.getTime() + t * MIN));
      const r = await both(0);
      expect([r.eligible, r.parties, r.partyBonusPaid]).toEqual([2, 1, 2]);
      expect(await gainsIn(communityId)).toHaveLength(0);
      expect(await gainsIn(tower, userB)).toHaveLength(1);
      await join(userB, communityId);
      const next = await both(15);
      expect([next.parties, next.partyBonusPaid]).toEqual([2, 2]); // la nouvelle communauté seulement
      expect(await gainsIn(communityId, userB)).toHaveLength(1);
      expect(await gainsIn(tower, userB)).toHaveLength(1);
    });

    it("jeu de cartes : le booster du jour Steam est donné dans la communauté jouée", async () => {
      vi.stubEnv("TCG_ENABLED", "true");
      await db.membership.deleteMany({ where: { userId, communityId } });
      await play(0, 30);
      expect((await db.boosterLedger.findMany({ where: { userId } })).map((l) => [l.communityId, l.source])).toEqual([[tower, "DAILY_PLAY"]]);
    });

    it("purge : les compteurs anciens de toutes les communautés", async () => {
      await db.steamPlayDay.createMany({ data: [communityId, tower].map((community) => ({ communityId: community, userId, dayKey: "2000-01-01" })) });
      expect(await lib.purgeSteamPlayDays()).toBe(2);
    });
  });
});
