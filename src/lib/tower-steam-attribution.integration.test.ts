import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Réglage de confidentialité Steam unique, côté attribution Tower : un défi mesurable et un défi « succès » généré ne sont
 * proposés qu'à un compte qui partage son activité. Postgres isolé (TEST_DATABASE_URL), Steam simulé (aucun appel réel).
 */
const url = process.env.TEST_DATABASE_URL;
const { achievements, catalogue } = vi.hoisted(() => ({ achievements: vi.fn(), catalogue: vi.fn() }));

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
vi.mock("@/lib/steam", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/steam")>()), getPlayerAchievements: achievements }));
vi.mock("@/lib/tower-steam-achievement-catalogue", () => ({ getCachedSteamAchievementCatalogue: catalogue }));
if (!url) console.warn("[tower-steam-attribution] Postgres absent : intégration ignorée.");

const communityId = "tower-sattr";
const sharer = "tower-sattr-share";
const discret = "tower-sattr-off";
const users = [sharer, discret];
const APPID = 4242;
let counter = 0;
const key = () => `tower-sattr-key-${String((counter += 1)).padStart(8, "0")}`;

describe.skipIf(!url)("attribution Tower et réglage Steam unique (intégration)", () => {
  let db: import("@prisma/client").PrismaClient;
  let api: typeof import("./tower-challenges");

  async function wipe() {
    await db.towerChallengeAttempt.deleteMany({ where: { communityId } });
    await db.towerChallengeDefinition.deleteMany({ where: { communityId } });
    await db.towerChallengeProgress.deleteMany({ where: { communityId } });
    await db.membership.deleteMany({ where: { communityId } });
    await db.userGame.deleteMany({ where: { userId: { in: users } } });
    await db.game.deleteMany({ where: { id: "sattr-game" } });
    await db.community.deleteMany({ where: { id: communityId } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    api = await import("./tower-challenges");
  });
  afterAll(async () => {
    if (db) { await wipe(); await db.$disconnect(); }
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_ANNOUNCE_ENABLED", "false");
    vi.stubEnv("GAME_PLATFORMS_ENABLED", "false");
    vi.stubEnv("TOWER_STEAM_AUTOVALIDATE_ENABLED", "true");
    vi.stubEnv("STEAM_API_KEY", "test-key-not-real");
    achievements.mockReset().mockResolvedValue({ ok: true, achievements: [] });
    catalogue.mockReset().mockResolvedValue([{ apiname: "ACH_A", name: "Succès A", description: "Fais A", percent: 25 }]);
    await wipe();
    await db.community.create({ data: { id: communityId, slug: communityId, name: communityId, status: "ACTIVE", towerChallengesEnabled: true } });
    for (const [index, id] of users.entries()) {
      await db.user.create({ data: { id, discordId: `77777777777777777${index}`, discordName: id, steamId64: `7656119800000090${index}`, steamPlayXpEnabled: id === sharer } });
      await db.membership.create({ data: { communityId, userId: id, status: "ACTIVE", joinedAt: new Date("2020-01-01T00:00:00Z") } });
    }
    await db.game.create({ data: { id: "sattr-game", name: "Jeu Steam test", source: "MANUAL", addedById: sharer, steamAppId: APPID } });
    for (const id of users) await db.userGame.create({ data: { userId: id, gameId: "sattr-game", owned: true } });
    await db.towerChallengeDefinition.create({
      data: { id: "sattr-def", communityId, mode: "SOLO", title: "Jouer 60 min", instructions: "Joue", rewardFloors: 2, gameId: "sattr-game", active: true,
        measureKind: "STEAM_PLAYTIME", measureAppId: APPID, measureTarget: 60 },
    });
  });

  const attemptOf = (userId: string) => db.towerChallengeAttempt.findFirst({ where: { communityId, userId } });
  const generated = () => db.towerChallengeDefinition.count({ where: { communityId, measureKind: "STEAM_ACHIEVEMENT" } });

  it("compte qui partage : défi « succès » généré et défi mesurable proposé", async () => {
    const result = await api.claimSoloTowerChallenge({ communityId, userId: sharer, requestKey: key() });
    expect(result.status).toBe("CLAIMED");
    expect(await generated()).toBe(1);
    expect(achievements).toHaveBeenCalledTimes(1);
    expect((await attemptOf(sharer))?.measureKind).not.toBeNull();
  });

  it("compte qui ne partage pas : aucun défi « succès » généré, aucun appel Steam, aucun défi mesurable", async () => {
    await api.claimSoloTowerChallenge({ communityId, userId: discret, requestKey: key() });
    expect(await generated()).toBe(0);
    expect(achievements).not.toHaveBeenCalled();
    expect(catalogue).not.toHaveBeenCalled();
    expect((await attemptOf(discret))?.measureKind ?? null).toBeNull();
  });
});
