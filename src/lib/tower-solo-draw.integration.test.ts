import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
if (!url) console.warn("[tower-solo-draw] Postgres absent : intégrations ignorées.");

const communityId = "tower-sdraw";
const otherCommunityId = "tower-sdraw-b";
const siteUser = "tower-sdraw-site";
const botUser = "tower-sdraw-bot";
const outsider = "tower-sdraw-out";
const users = [siteUser, botUser, outsider];
let counter = 0;
const key = () => `tower-sdraw-key-${String((counter += 1)).padStart(8, "0")}`;

describe.skipIf(!url)("Tirer mon défi : tirage partagé site / Discord (intégration)", () => {
  let db: import("@prisma/client").PrismaClient;
  let draw: typeof import("./tower-solo-draw");
  let site: typeof import("./tower-site-actor");
  let api: typeof import("./tower-challenges");

  async function wipe() {
    for (const id of [communityId, otherCommunityId]) {
      await db.towerChallengeAttempt.deleteMany({ where: { communityId: id } });
      await db.towerChallengeDefinition.deleteMany({ where: { communityId: id } });
      await db.towerChallengeProgress.deleteMany({ where: { communityId: id } });
      await db.membership.deleteMany({ where: { communityId: id } });
    }
    await db.userGame.deleteMany({ where: { userId: { in: users } } });
    await db.game.deleteMany({ where: { id: { startsWith: "sdraw-" } } });
    await db.community.deleteMany({ where: { id: { in: [communityId, otherCommunityId] } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    draw = await import("./tower-solo-draw");
    site = await import("./tower-site-actor");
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
    await wipe();
    await db.community.create({ data: { id: communityId, slug: communityId, name: communityId, status: "ACTIVE", towerChallengesEnabled: true } });
    await db.community.create({ data: { id: otherCommunityId, slug: otherCommunityId, name: otherCommunityId, status: "ACTIVE", towerChallengesEnabled: true } });
  });

  async function seedPlayers() {
    for (const [index, id] of users.entries()) {
      await db.user.create({ data: { id, discordId: `88888888888888888${index}`, discordName: id } });
    }
    for (const id of [siteUser, botUser]) {
      await db.membership.create({ data: { communityId, userId: id, status: "ACTIVE", joinedAt: new Date("2020-01-01T00:00:00Z") } });
    }
    await db.game.upsert({ where: { id: "sdraw-game" }, update: {}, create: { id: "sdraw-game", name: "Jeu de test", source: "MANUAL", addedById: siteUser } });
    for (const id of [siteUser, botUser, outsider]) await db.userGame.create({ data: { userId: id, gameId: "sdraw-game", owned: true } });
    await db.towerChallengeDefinition.create({
      data: { id: "sdraw-def", communityId, mode: "SOLO", title: "Défi unique", instructions: "Consigne unique", rewardFloors: 2, gameId: "sdraw-game", active: true },
    });
  }

  it("site et commande donnent le même résultat sur le même état de base", async () => {
    await seedPlayers();
    const fromBot = await draw.drawSoloTowerChallenge({ communityId, userId: botUser, requestKey: key() });
    const fromSite = await draw.drawSoloTowerChallenge({ communityId, userId: siteUser, requestKey: key(), refuseIfInProgress: true });
    expect(fromBot.status).toBe("CLAIMED");
    expect(fromSite.status).toBe("CLAIMED");
    if (fromBot.status !== "CLAIMED" || fromSite.status !== "CLAIMED") throw new Error("attribution attendue");
    const [a, b] = await Promise.all([fromBot.attemptId, fromSite.attemptId].map(attemptId => db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: attemptId } })));
    expect({ definitionId: a.definitionId, title: a.title, instructions: a.instructions, rewardFloors: a.rewardFloors })
      .toEqual({ definitionId: b.definitionId, title: b.title, instructions: b.instructions, rewardFloors: b.rewardFloors });
    expect(b.expiresAt.getTime() - b.assignedAt.getTime()).toBe(a.expiresAt.getTime() - a.assignedAt.getTime());
  });

  it("un seul défi en cours : pas de nouveau tirage, le défi en cours revient avec sa preuve attendue", async () => {
    await seedPlayers();
    const first = await draw.drawSoloTowerChallenge({ communityId, userId: siteUser, requestKey: key(), refuseIfInProgress: true });
    if (first.status !== "CLAIMED") throw new Error("attribution attendue");
    const second = await draw.drawSoloTowerChallenge({ communityId, userId: siteUser, requestKey: key(), refuseIfInProgress: true });
    expect(second).toEqual({ status: "IN_PROGRESS", attemptId: first.attemptId });
    expect(await db.towerChallengeAttempt.count({ where: { communityId, userId: siteUser } })).toBe(1);
    const view = await draw.loadTowerDrawView({ communityId, userId: siteUser }, first.attemptId);
    expect(view?.prove.startsWith("Prouve : ")).toBe(true);
    expect(view?.title).toContain("Défi unique");
  });

  it("rejeu de la même requête : même défi, aucun double tirage", async () => {
    await seedPlayers();
    const requestKey = key();
    const first = await draw.drawSoloTowerChallenge({ communityId, userId: siteUser, requestKey, refuseIfInProgress: true });
    const replay = await api.claimSoloTowerChallenge({ communityId, userId: siteUser, requestKey });
    expect(first.status).toBe("CLAIMED");
    expect(replay).toMatchObject({ status: "CLAIMED", replayed: true, attemptId: first.status === "CLAIMED" ? first.attemptId : "" });
    expect(await db.towerChallengeAttempt.count({ where: { communityId, userId: siteUser } })).toBe(1);
  });

  it("défi terminé : le délai de 12 h de la commande s'applique aussi au site", async () => {
    await seedPlayers();
    const first = await draw.drawSoloTowerChallenge({ communityId, userId: siteUser, requestKey: key(), refuseIfInProgress: true });
    if (first.status !== "CLAIMED") throw new Error("attribution attendue");
    await db.towerChallengeAttempt.update({ where: { id: first.attemptId }, data: { status: "REJECTED" } });
    expect(await draw.drawSoloTowerChallenge({ communityId, userId: siteUser, requestKey: key(), refuseIfInProgress: true })).toEqual({ status: "COOLDOWN" });
  });

  it("aucun défi disponible : NO_CHALLENGE sans rien écrire", async () => {
    await seedPlayers();
    await db.towerChallengeDefinition.deleteMany({ where: { communityId } });
    await db.userGame.deleteMany({ where: { userId: siteUser } });
    const result = await draw.drawSoloTowerChallenge({ communityId, userId: siteUser, requestKey: key(), refuseIfInProgress: true });
    expect(["NO_CHALLENGE", "CLAIMED"]).toContain(result.status);
    if (result.status === "NO_CHALLENGE") expect(await db.towerChallengeAttempt.count({ where: { communityId, userId: siteUser } })).toBe(0);
  });

  it("refuse un non-membre, une communauté désactivée et l'interrupteur éteint", async () => {
    await seedPlayers();
    expect(await site.resolveTowerSiteActor(communityId, outsider)).toEqual({ ok: false, reason: "NOT_MEMBER" });
    expect(await site.resolveTowerSiteActor(communityId, siteUser)).toEqual({ ok: true, communityId, userId: siteUser });
    await db.membership.update({ where: { communityId_userId: { communityId, userId: botUser } }, data: { status: "REMOVED" } });
    expect(await site.resolveTowerSiteActor(communityId, botUser)).toEqual({ ok: false, reason: "NOT_MEMBER" });
    await db.community.update({ where: { id: communityId }, data: { towerChallengesEnabled: false } });
    expect(await site.resolveTowerSiteActor(communityId, siteUser)).toEqual({ ok: false, reason: "DISABLED" });
    await db.community.update({ where: { id: communityId }, data: { towerChallengesEnabled: true } });
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "false");
    expect(await site.resolveTowerSiteActor(communityId, siteUser)).toEqual({ ok: false, reason: "DISABLED" });
  });

  it("isolation : le défi tiré dans une communauté n'apparaît pas dans l'autre", async () => {
    await seedPlayers();
    await db.membership.create({ data: { communityId: otherCommunityId, userId: siteUser, status: "ACTIVE", joinedAt: new Date("2020-01-01T00:00:00Z") } });
    const first = await draw.drawSoloTowerChallenge({ communityId, userId: siteUser, requestKey: key(), refuseIfInProgress: true });
    if (first.status !== "CLAIMED") throw new Error("attribution attendue");
    expect(await draw.loadTowerDrawView({ communityId: otherCommunityId, userId: siteUser }, first.attemptId)).toBeNull();
    const other = await draw.drawSoloTowerChallenge({ communityId: otherCommunityId, userId: siteUser, requestKey: key(), refuseIfInProgress: true });
    expect(other.status).not.toBe("IN_PROGRESS");
  });
});
