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

  it("filet glissant : au plus 6 gains par 24 h dans le ledger", async () => {
    for (let k = 1; k <= 6; k += 1) await db.xpEvent.create({ data: { communityId, userId, reason: "STEAM_PLAY", sourceId: `ancien:h${k}`, amount: 10 } });
    for (let t = 0; t <= 100; t += 15) await tick(t);
    expect(await gains()).toHaveLength(6);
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
});
