import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TOWER_POPULAR_GAMES_CHALLENGES } from "./tower-challenge-popular-games-catalogue";

const url = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
if (!url) console.warn("[tower-challenge-draw] Postgres absent : intégrations ignorées.");

const communityId = "tower-draw";
const userId = "tower-draw-player";
const discordId = "777777777777777777";

describe.skipIf(!url)("tirage catalogue Tower (intégration)", () => {
  let db: import("@prisma/client").PrismaClient;
  let api: typeof import("./tower-challenges");
  let keyCounter = 0;
  const claim = () => {
    keyCounter += 1;
    return api.claimSoloTowerChallenge({ communityId, userId, requestKey: `tower-draw-key-${String(keyCounter).padStart(8, "0")}` });
  };
  const attemptOf = async (attemptId: string) => db.towerChallengeAttempt.findUniqueOrThrow({
    where: { id: attemptId }, include: { definition: true },
  });

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    api = await import("./tower-challenges");
  });
  afterAll(async () => {
    if (db) {
      // Aucune trace ne doit rester : d'autres fichiers d'intégration comptent les lignes globales Tower.
      await db.towerChallengeAttempt.deleteMany({ where: { communityId } });
      await db.towerChallengeDefinition.deleteMany({ where: { communityId } });
      await db.userGame.deleteMany({ where: { userId: { in: [userId, "tower-draw-mate"] } } });
      await db.game.deleteMany({ where: { id: { startsWith: "draw-" } } });
      await db.towerChallengeProgress.deleteMany({ where: { communityId } });
      await db.communityTeamMember.deleteMany({ where: { communityId } });
      await db.communityTeam.deleteMany({ where: { communityId } });
      await db.membership.deleteMany({ where: { communityId } });
      await db.community.deleteMany({ where: { id: communityId } });
      await db.user.deleteMany({ where: { id: { in: [userId, "tower-draw-mate"] } } });
      await db.$disconnect();
    }
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_ANNOUNCE_ENABLED", "false");
    vi.stubEnv("GAME_PLATFORMS_ENABLED", "false");
    await db.towerChallengeAttempt.deleteMany({ where: { communityId } });
    await db.towerChallengeDefinition.deleteMany({ where: { communityId } });
    await db.communityTeamMember.deleteMany({ where: { communityId } });
    await db.communityTeam.deleteMany({ where: { communityId } });
    await db.userGame.deleteMany({ where: { userId } });
    await db.game.deleteMany({ where: { id: { startsWith: "draw-" } } });
    await db.towerChallengeProgress.deleteMany({ where: { communityId } });
    await db.membership.deleteMany({ where: { communityId } });
    await db.community.deleteMany({ where: { id: communityId } });
    await db.user.deleteMany({ where: { id: { in: [userId, "tower-draw-mate"] } } });
    await db.community.create({
      data: { id: communityId, slug: communityId, name: communityId, status: "ACTIVE", towerChallengesEnabled: true },
    });
    await db.user.create({ data: { id: userId, discordId, discordName: "Joueur tirage" } });
    await db.membership.create({
      data: { communityId, userId, status: "ACTIVE", joinedAt: new Date("2020-01-01T00:00:00Z") },
    });
  });

  it("un joueur qui possède CS2 (Steam 730) reçoit un défi CS2, jamais « Aucun défi n'est disponible »", async () => {
    await db.game.create({ data: { id: "draw-cs2", name: "Counter-Strike 2", source: "STEAM", steamAppId: 730, addedById: userId } });
    await db.userGame.create({ data: { userId, gameId: "draw-cs2", owned: true } });
    const result = await claim();
    expect(result.status).toBe("CLAIMED");
    if (result.status !== "CLAIMED") throw new Error("Attribution attendue");
    const attempt = await attemptOf(result.attemptId);
    expect(attempt.definition.gameId).toBe("draw-cs2");
    expect(attempt.title).toContain("Counter-Strike 2");
    expect(TOWER_POPULAR_GAMES_CHALLENGES.filter((challenge) => challenge.game === "CS2").map((challenge) => challenge.title))
      .toContain(attempt.definition.title);
  });

  it("un joueur sans aucun jeu reçoit quand même un défi (« Un peu de tout »)", async () => {
    const result = await claim();
    expect(result.status).toBe("CLAIMED");
    if (result.status !== "CLAIMED") throw new Error("Attribution attendue");
    const attempt = await attemptOf(result.attemptId);
    expect(attempt.definition.gameId).toBeNull();
    expect(attempt.title.startsWith("🎲 Un peu de tout")).toBe(true);
  });

  it("le tirage d'équipe branche le même catalogue : deux membres qui possèdent CS2 reçoivent un défi CS2", async () => {
    const mate = "tower-draw-mate";
    await db.community.update({ where: { id: communityId }, data: { communityTeamsEnabled: true } });
    await db.user.create({ data: { id: mate, discordId: "888888888888888888", discordName: "Coéquipier" } });
    await db.membership.create({ data: { communityId, userId: mate, status: "ACTIVE", joinedAt: new Date("2020-01-01T00:00:00Z") } });
    await db.game.create({ data: { id: "draw-cs2", name: "Counter-Strike 2", source: "STEAM", steamAppId: 730, addedById: userId } });
    await db.userGame.createMany({ data: [
      { userId, gameId: "draw-cs2", owned: true },
      { userId: mate, gameId: "draw-cs2", owned: true },
    ] });
    await db.communityTeam.create({ data: {
      id: "draw-team", communityId, gameId: "draw-cs2", createdById: userId, captainId: userId,
      name: "Test tirage", description: "Équipe de test", platform: "PC", maxMembers: 5,
    } });
    await db.communityTeamMember.createMany({ data: [
      { communityId, teamId: "draw-team", userId },
      { communityId, teamId: "draw-team", userId: mate },
    ] });
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "true");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T17:30:00Z")); // 18:30 à Paris (hiver)
    try {
      const result = await api.getTeamDailyTowerChallenge({ communityId, userId, teamId: "draw-team" });
      expect(result.status).toBe("TEAM_CHALLENGE");
      if (result.status !== "TEAM_CHALLENGE") throw new Error("Défi d'équipe attendu");
      const attempt = await attemptOf(result.attempt.id);
      expect(attempt.definition.gameId).toBe("draw-cs2");
      expect(attempt.title).toContain("Counter-Strike 2");
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    }
  });

  it("ne propose jamais un jeu payant que le joueur ne possède pas", async () => {
    await db.game.create({ data: { id: "draw-cs2", name: "Counter-Strike 2", source: "STEAM", steamAppId: 730, addedById: userId } });
    await db.userGame.create({ data: { userId, gameId: "draw-cs2", owned: true } });
    const result = await claim();
    expect(result.status).toBe("CLAIMED");
    if (result.status !== "CLAIMED") throw new Error("Attribution attendue");
    const attempt = await attemptOf(result.attemptId);
    expect(attempt.definition.gameId).toBe("draw-cs2");
    expect(attempt.title).not.toMatch(/Valorant|Elden Ring|GTA V|Terraria/);
    expect(await db.towerChallengeDefinition.count({ where: { communityId, gameId: { not: "draw-cs2" } } })).toBe(0);
  });
});
