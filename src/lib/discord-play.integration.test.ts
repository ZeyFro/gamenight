import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: process.env.TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL }) : {} };
});
// Aucun appel Discord ni Steam réel.
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
vi.mock("@/lib/error-log", () => ({ persistServerError: vi.fn() }));
vi.mock("@/lib/steam", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/steam")>()),
  getGamePlaytimeMinutes: vi.fn(async () => ({ ok: false as const, reason: "private" as const })),
}));
if (!TEST_DATABASE_URL) console.warn("[discord-play] TEST_DATABASE_URL absente : tests PostgreSQL SKIPPÉS.");

const MIN = 60_000;
const GUILD = "guild-play";

describe.skipIf(!TEST_DATABASE_URL)("jeu affiché sur Discord (PostgreSQL isolée)", () => {
  let db: PrismaClient;
  let lib: typeof import("./discord-play");
  let communityId: string;
  let a: string;
  let b: string;
  /** Aujourd'hui 06:00 UTC : le même jour civil à Paris pour quelques heures. */
  let base: number;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    lib = await import("./discord-play");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    vi.stubEnv("DISCORD_PLAY_ENABLED", "true");
    vi.stubEnv("MISSIONS_ENABLED", "true");
    await db.$executeRawUnsafe('TRUNCATE "DiscordVoiceEntry", "DiscordGameName", "PartyMissionClaim", "SteamPlayDay", "LevelUpEvent", "XpEvent", "Notification", "CommunityMemberStats", "Membership", "User", "Community", "Game" CASCADE');
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    communityId = await (await import("@/lib/default-community")).getDefaultCommunityId();
    await db.community.update({ where: { id: communityId }, data: { discordGuildId: GUILD } });
    const owner = await db.user.create({ data: { discordId: "dp-catalogue", discordName: "catalogue" } });
    for (const name of ["Valheim", "Portal 2"]) await db.game.create({ data: { name, source: "MANUAL", addedById: owner.id } });
    base = new Date().setUTCHours(6, 0, 0, 0);
    a = await makeUser("a");
    b = await makeUser("b");
  });

  async function makeUser(name: string, consent = true) {
    const user = await db.user.create({ data: { discordId: `dp-${name}`, discordName: name, discordPlayEnabled: consent } });
    await db.membership.create({ data: { userId: user.id, communityId, status: "ACTIVE" } });
    return user.id;
  }
  const at = (minute: number) => base + minute * MIN;
  const span = (name: string, from: number, to: number, gameName = "Valheim") =>
    lib.recordDiscordSpan({ guildId: GUILD, discordId: `dp-${name}`, gameName, from: at(from), to: at(to) });
  const party = (gameName: string | null, from: number, to: number, names = ["a", "b"]) =>
    lib.recordDiscordVoice({ guildId: GUILD, gameName, discordIds: names.map(n => `dp-${n}`), startedAt: new Date(at(from)), endedAt: new Date(at(to)) });
  const gains = (userId = a) => db.xpEvent.findMany({ where: { userId, reason: "STEAM_PLAY" } });
  const entries = () => db.discordVoiceEntry.findMany({ orderBy: { startedAt: "asc" }, include: { members: true } });
  const claims = () => db.partyMissionClaim.findMany();

  it("sans accord (défaut) : rien n'est écrit", async () => {
    await makeUser("c", false);
    expect((await db.user.create({ data: { discordId: "dp-neuf", discordName: "neuf" } })).discordPlayEnabled).toBe(false);
    await span("c", 0, 120);
    expect(await party("Valheim", 0, 30, ["a", "c"])).toBe(false);
    expect(await db.discordPlayInterval.count()).toBe(0);
    expect(await db.steamPlayDay.count()).toBe(0);
    expect(await entries()).toHaveLength(0);
  });

  it("même barème que Steam ; les périodes qui se suivent ne font qu'une ligne et un rejeu ne repaie pas", async () => {
    expect(await span("a", 0, 40)).toBe(0);
    expect(await span("a", 40, 70)).toBe(1);
    expect(await span("a", 40, 70)).toBe(0);
    const [interval] = await db.discordPlayInterval.findMany();
    expect([interval.startedAt.getTime(), interval.endedAt.getTime()]).toEqual([at(0), at(70)]);
    expect((await gains()).map(g => g.sourceId.endsWith(":h1"))).toEqual([true]);
    expect((await gains())[0].amount).toBe((await import("./steam-play-xp-rules")).hourXp(1));
  });

  it("jamais deux fois la même heure : le temps déjà compté par Steam n'ajoute rien", async () => {
    const dayKey = (await import("./tower-challenge-rules")).getTowerParisDayKey(new Date(at(0)));
    const start = at(0) / MIN;
    await db.steamPlayDay.create({ data: { communityId, userId: a, dayKey, minutes: 60, playtimeDeltaMinutes: 60, paidHours: 1, steamSpans: [[start, start + 60]] } });
    expect(await span("a", 0, 60)).toBe(0);
    expect(await span("a", 60, 120)).toBe(1);
    expect((await gains()).map(g => g.sourceId)).toEqual([`${dayKey}:h2`]);
  });

  it("plafond commun de 6 h par jour", async () => {
    await span("a", 0, 240);
    await span("a", 240, 480, "Portal 2");
    expect(await gains()).toHaveLength(6);
  });

  it("jeu inconnu : enregistré sans XP, puis compté une fois reconnu par un admin", async () => {
    expect(await span("a", 0, 120, "Jeu Mystère")).toBe(0);
    expect(await db.discordPlayInterval.count()).toBe(1);
    expect(await db.discordGameName.findMany({ select: { status: true } })).toEqual([{ status: "PENDING" }]);
    const game = await db.game.findFirstOrThrow({ where: { name: "Valheim" } });
    await db.discordGameName.updateMany({ data: { status: "APPROVED", gameId: game.id } });
    expect(await span("a", 120, 180, "Jeu Mystère")).toBe(1);
  });

  it("partie : mission « avec des potes » une seule fois par jeu et par jour, affinité, aucune XP ni bonus", async () => {
    await party("Valheim", 0, 15);
    await party("Valheim", 0, 30);
    expect(await entries()).toHaveLength(1);
    expect(await claims()).toHaveLength(2);
    expect(await lib.discordPartyDays(communityId, a, b)).toHaveLength(1);
    expect(await db.xpEvent.count()).toBe(0);
  });

  it("une partie Steam déjà comptée ce jour-là sur le même jeu n'est pas recomptée", async () => {
    const dayKey = (await import("./tower-challenge-rules")).getTowerParisDayKey(new Date(at(0)));
    const game = await db.game.findFirstOrThrow({ where: { name: "Valheim" } });
    await db.partyMissionClaim.create({ data: { communityId, userId: a, dayKey, gameKey: `game:${game.id}` } });
    await party("Valheim", 0, 15);
    expect((await claims()).filter(c => c.userId === a)).toHaveLength(1);
  });

  it("les jeux enchaînés forment UNE soirée vocale, avec le début et la fin de chacun ; une longue coupure en ouvre une autre", async () => {
    await party("Valheim", 0, 30);
    await party("Portal 2", 35, 60);
    await party("Valheim", 200, 230);
    const rows = await entries();
    expect(new Set(rows.slice(0, 2).map(e => e.eveningId)).size).toBe(1);
    expect(rows[2].eveningId).not.toBe(rows[0].eveningId);
    const [, first] = await lib.myVoiceEvenings(a);
    expect(first.games.map(g => [g.gameName, g.startedAt.getTime(), g.endedAt.getTime()])).toEqual([["Valheim", at(0), at(30)], ["Portal 2", at(35), at(60)]]);
  });

  it("deux groupes sur deux jeux = deux parties", async () => {
    await makeUser("c");
    await makeUser("d");
    await party("Valheim", 0, 20);
    await party("Portal 2", 0, 20, ["c", "d"]);
    const rows = await entries();
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map(e => e.eveningId)).size).toBe(2);
  });

  it("chacun son jeu : XP solo et souvenir, ni affinité ni mission ni XP en plus", async () => {
    await span("a", 0, 60);
    await span("b", 0, 60, "Portal 2");
    await party(null, 0, 60);
    expect((await entries()).map(e => e.gameName)).toEqual([null]);
    expect(await claims()).toHaveLength(0);
    expect(await lib.discordPartyDays(communityId, a, b)).toEqual([]);
    expect(await db.xpEvent.count()).toBe(2);
  });

  it("retrait : tout est effacé, l'XP reste ; une écriture en retard est refusée", async () => {
    await span("a", 0, 60);
    await party("Valheim", 0, 20);
    await db.user.update({ where: { id: a }, data: { discordPlayEnabled: false } });
    await lib.deleteDiscordPlayData(a);
    await span("a", 60, 120);
    expect(await db.discordPlayInterval.count()).toBe(0);
    expect(await entries()).toHaveLength(0);
    expect((await db.steamPlayDay.findFirstOrThrow({ where: { userId: a } })).discordSpans).toEqual([]);
    expect(await gains()).toHaveLength(1);
  });

  it("de bout en bout, bot simulé : deux membres en vocal sur le même jeu, relevés toutes les 5 minutes", async () => {
    const { startDiscordPlayRuntime } = await import("./discord-play-runtime");
    let clock = at(0);
    type Events = import("./discord-presence-gateway").PresenceEvents;
    const bot: { events?: Events } = {};
    const runtime = await startDiscordPlayRuntime({ token: "test", voice: true }, {
      now: () => clock,
      createGateway: options => {
        bot.events = options.events;
        return { start: async () => {}, reconnect: () => {}, stop: () => {} };
      },
    });
    bot.events!.onGuild(GUILD, null, clock);
    for (const id of ["dp-a", "dp-b", "dp-inconnu"]) {
      bot.events!.onVoice(GUILD, id, "v1", clock);
      bot.events!.onPresence(GUILD, id, ["Valheim"], clock);
    }
    for (let minute = 5; minute <= 65; minute += 5) {
      clock = at(minute);
      await runtime.flush();
    }
    runtime.stop();
    const rows = await entries();
    expect(rows.map(e => [e.gameName, e.startedAt.getTime(), e.endedAt.getTime(), e.members.length])).toEqual([["Valheim", at(0), at(65), 2]]);
    expect(await db.discordPlayInterval.count()).toBe(2);
    expect(await gains()).toHaveLength(1);
    expect(await claims()).toHaveLength(2);
  });

  it("nom écarté : ce qui en avait été gardé est effacé", async () => {
    await span("a", 0, 30, "Éditeur de code");
    await lib.forgetGameName("Éditeur de code");
    expect(await db.discordPlayInterval.count()).toBe(0);
  });

  it("purge : 30 jours pour le temps de jeu, 1 an pour les soirées vocales", async () => {
    await span("a", 0, 20);
    await party("Valheim", 0, 20);
    await lib.purgeDiscordPlay(new Date(at(0) + 31 * 86_400_000));
    expect(await db.discordPlayInterval.count()).toBe(0);
    expect(await entries()).toHaveLength(1);
    await lib.purgeDiscordPlay(new Date(at(0) + 366 * 86_400_000));
    expect(await entries()).toHaveLength(0);
  });
});
