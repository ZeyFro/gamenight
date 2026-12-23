import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { friendPairKey } from "@/lib/friends-rules";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
// Aucun appel Steam réel ni annonce Discord.
const steam = vi.hoisted(() => ({ playtime: 1000 }));
vi.mock("@/lib/steam", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/steam")>()),
  getGamePlaytimeMinutes: vi.fn(async () => ({ ok: true as const, minutes: steam.playtime })),
}));
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
vi.mock("@/lib/error-log", () => ({ persistServerError: vi.fn() }));
if (!TEST_DATABASE_URL) console.warn("[missions-hôtes] Postgres local absent : intégrations SKIPPÉES.");

type Scope = "DAILY" | "WEEKLY";
const MIN = 60_000;

// Branchements de la progression sur les évènements existants : un seul comptage par évènement NOUVEAU.
describe.skipIf(!TEST_DATABASE_URL)("missions : branchements aux évènements hôtes (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let booster: typeof import("@/lib/tcg/booster-service");
  let dup: typeof import("@/lib/tcg/duplicate-service");
  let bonus: typeof import("@/lib/session-validated-bonus");
  let steamLib: typeof import("@/lib/steam-play-xp");
  let rules: typeof import("./rules");
  let communityId: string;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    booster = await import("@/lib/tcg/booster-service");
    dup = await import("@/lib/tcg/duplicate-service");
    bonus = await import("@/lib/session-validated-bonus");
    steamLib = await import("@/lib/steam-play-xp");
    rules = await import("./rules");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    vi.stubEnv("MISSIONS_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("STEAM_PLAY_XP_ENABLED", "true");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    steam.playtime = 1000;
    await db.$executeRawUnsafe('TRUNCATE "Card", "MissionAssignment", "SteamPlayDay", "XpEvent", "CommunityMemberStats", "Membership", "Community", "User", "RateLimitWindow" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const makeUser = async (extra: { steamId64?: string; steamPlayXpEnabled?: boolean; steamPublic?: boolean } = {}) => {
    const u = await db.user.create({ data: { discordId: `mh-${++serial}`, discordName: `Joueur ${serial}`, ...extra } });
    await db.membership.create({ data: { communityId, userId: u.id, status: "ACTIVE" } });
    return u;
  };
  /** Sème une mission pour la période de `now` (jour/semaine de Paris), comme le ferait la génération. */
  const seed = (userId: string, scope: Scope, missionType: string, target: number, now: Date, slot = 0) =>
    db.missionAssignment.create({ data: { communityId, userId, scope, periodKey: rules.missionPeriodKey(scope, now), slot, missionType, target } });
  const seedPair = async (userId: string, type: string, now: Date, dailyTarget = 10, weeklyTarget = 10, slot = 0) => {
    await seed(userId, "DAILY", type, dailyTarget, now, slot);
    await seed(userId, "WEEKLY", type, weeklyTarget, now, slot);
  };
  const progressOf = async (userId: string, type: string, scope: Scope) =>
    (await db.missionAssignment.findFirstOrThrow({ where: { userId, missionType: type, scope } })).progress;
  const makeCard = (rarity: "COMMON" | "RARE") => db.card.create({ data: { code: `c-${++serial}`, name: `Carte ${serial}`, rarity } });
  const give = (userId: string, cardId: string, quantity: number) => db.cardInventory.create({ data: { communityId, userId, cardId, quantity } });

  it("booster ouvert : +1 au jour et à la semaine ; un refus (aucun booster) ne compte pas", async () => {
    const u = await makeUser();
    await makeCard("COMMON");
    await seedPair(u.id, "BOOSTER_OPENED", new Date());
    expect((await booster.openBooster(u.id, communityId)).ok).toBe(false);
    expect(await progressOf(u.id, "BOOSTER_OPENED", "DAILY")).toBe(0);
    await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 2 } });
    expect((await booster.openBooster(u.id, communityId)).ok).toBe(true);
    expect(await progressOf(u.id, "BOOSTER_OPENED", "DAILY")).toBe(1);
    expect(await progressOf(u.id, "BOOSTER_OPENED", "WEEKLY")).toBe(1);
  });

  it("interrupteur des missions éteint : le booster s'ouvre, aucune progression", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "");
    const u = await makeUser();
    await makeCard("COMMON");
    await seedPair(u.id, "BOOSTER_OPENED", new Date());
    await db.boosterBalance.create({ data: { communityId, userId: u.id, count: 1 } });
    expect((await booster.openBooster(u.id, communityId)).ok).toBe(true);
    expect(await progressOf(u.id, "BOOSTER_OPENED", "DAILY")).toBe(0);
  });

  it("recyclage : compte les exemplaires recyclés ; fabrication ; échange pour les DEUX participants", async () => {
    const a = await makeUser();
    const b = await makeUser();
    const now = new Date();
    for (const u of [a, b]) {
      await seedPair(u.id, "CARD_RECYCLED", now);
      await seedPair(u.id, "CARD_CRAFTED", now, 10, 10, 1);
      await seedPair(u.id, "CARD_TRADED", now, 10, 10, 2);
    }
    // Les types de portée hebdomadaire seule n'existent pas au jour : on sème, c'est un test de branchement.
    const c1 = await makeCard("COMMON");
    const c2 = await makeCard("COMMON");
    await give(a.id, c1.id, 4);
    await give(b.id, c2.id, 3);
    await db.friendship.create({ data: { requesterId: a.id, addresseeId: b.id, pairKey: friendPairKey(a.id, b.id), status: "ACCEPTED" } });

    expect((await dup.recycleDuplicates(a.id, communityId, c1.id, 2)).ok).toBe(true);
    expect(await progressOf(a.id, "CARD_RECYCLED", "DAILY")).toBe(2);
    expect((await dup.recycleDuplicates(a.id, communityId, c1.id, 5)).ok).toBe(false); // refus : rien de compté
    expect(await progressOf(a.id, "CARD_RECYCLED", "WEEKLY")).toBe(2);

    await db.fragmentBalance.updateMany({ where: { communityId, userId: a.id, rarity: "COMMON" }, data: { amount: 100 } });
    // c1 est possédée : la seule carte manquante de « a » est c2.
    expect(await dup.craftMissingCard(a.id, communityId, { gameKey: "autres", rarity: "COMMON" })).toMatchObject({ ok: true, card: { cardId: c2.id } });
    expect(await progressOf(a.id, "CARD_CRAFTED", "WEEKLY")).toBe(1);
    expect((await dup.craftMissingCard(a.id, communityId, { gameKey: "autres", rarity: "COMMON" })).ok).toBe(false); // plus rien ne manque
    expect(await progressOf(a.id, "CARD_CRAFTED", "WEEKLY")).toBe(1);
    expect((await dup.craftMissingCard(b.id, communityId, { gameKey: "autres", rarity: "COMMON" })).ok).toBe(false); // pas de fragments
    expect(await progressOf(b.id, "CARD_CRAFTED", "WEEKLY")).toBe(0);

    const trade = { initiatorId: a.id, partnerId: b.id, communityId, offeredCardId: c1.id, requestedCardId: c2.id };
    expect((await dup.executeCardTrade(trade)).ok).toBe(true);
    expect(await progressOf(a.id, "CARD_TRADED", "WEEKLY")).toBe(1);
    expect(await progressOf(b.id, "CARD_TRADED", "WEEKLY")).toBe(1);
    expect((await dup.executeCardTrade({ ...trade, offeredCardId: c2.id, requestedCardId: c2.id })).ok).toBe(false);
    expect(await progressOf(a.id, "CARD_TRADED", "WEEKLY")).toBe(1);
  });

  it("soirée validée : +1 par joueur crédité, un rejeu de la validation ne recompte pas", async () => {
    const users = [await makeUser(), await makeUser(), await makeUser()];
    const now = new Date();
    for (const u of users) await seedPair(u.id, "SESSION_VALIDATED", now, 2, 2);
    const session = { id: `s-${++serial}`, communityId, createdById: users[0].id };
    const ids = users.map(u => u.id);
    expect(await bonus.awardSessionValidatedBonus(session, ids)).toBe(3);
    expect(await bonus.awardSessionValidatedBonus(session, ids)).toBe(0);
    for (const u of users) expect(await progressOf(u.id, "SESSION_VALIDATED", "DAILY")).toBe(1);
    // Moins de 2 joueurs confirmés : aucun bonus, aucune progression.
    const lone = { id: `s-${++serial}`, communityId, createdById: users[0].id };
    expect(await bonus.awardSessionValidatedBonus(lone, [users[0].id])).toBe(0);
    expect(await progressOf(users[0].id, "SESSION_VALIDATED", "DAILY")).toBe(1);
  });

  describe("Steam", () => {
    const G = { name: "Jeu A", appid: 111 };
    let base: Date;
    beforeEach(() => { base = new Date(); base.setUTCHours(6, 0, 0, 0); });
    const pass = (minutes: number, entries: Array<[{ id: string; steamId64: string }, { name: string; appid: number } | null]>) => {
      steam.playtime = 1000 + minutes;
      return steamLib.recordSteamPlayAndAward(entries.map(([u]) => u), Promise.resolve(new Map(entries.map(([u, g]) => [u.steamId64, g]))), new Date(base.getTime() + minutes * MIN));
    };
    const optIn = { steamPlayXpEnabled: true, steamPublic: true };

    it("minutes comptées : la mission suit exactement SteamPlayDay.minutes (jour et semaine)", async () => {
      const a = await makeUser({ ...optIn, steamId64: "76561190000000011" });
      await seedPair(a.id, "STEAM_PLAY_MINUTES", base, 120, 600);
      const A = { id: a.id, steamId64: "76561190000000011" };
      await pass(0, [[A, G]]);
      await pass(15, [[A, G]]);
      await pass(30, [[A, G]]);
      const counted = (await db.steamPlayDay.findFirstOrThrow({ where: { userId: a.id } })).minutes;
      expect(counted).toBeGreaterThan(0);
      expect(await progressOf(a.id, "STEAM_PLAY_MINUTES", "DAILY")).toBe(Math.min(counted, 120));
      expect(await progressOf(a.id, "STEAM_PLAY_MINUTES", "WEEKLY")).toBe(counted);
    });

    it("réglage Steam coupé : aucune lecture, aucune progression Steam", async () => {
      const a = await makeUser({ steamPlayXpEnabled: false, steamPublic: true, steamId64: "76561190000000012" });
      await seedPair(a.id, "STEAM_PLAY_MINUTES", base, 120, 600);
      await pass(0, [[{ id: a.id, steamId64: "76561190000000012" }, G]]);
      await pass(30, [[{ id: a.id, steamId64: "76561190000000012" }, G]]);
      expect(await progressOf(a.id, "STEAM_PLAY_MINUTES", "DAILY")).toBe(0);
    });

    it("partie détectée : +1 chacun, un rejeu du cron ne recompte pas", async () => {
      const a = await makeUser({ ...optIn, steamId64: "76561190000000013" });
      const b = await makeUser({ ...optIn, steamId64: "76561190000000014" });
      for (const u of [a, b]) await seedPair(u.id, "STEAM_PARTY", base, 2, 4);
      const A = { id: a.id, steamId64: "76561190000000013" };
      const B = { id: b.id, steamId64: "76561190000000014" };
      await pass(0, [[A, G], [B, G]]);
      await pass(0, [[A, G], [B, G]]);
      await pass(15, [[A, G], [B, G]]);
      for (const u of [a, b]) {
        expect(await progressOf(u.id, "STEAM_PARTY", "DAILY")).toBe(1);
        expect(await progressOf(u.id, "STEAM_PARTY", "WEEKLY")).toBe(1);
      }
    });
  });
});
