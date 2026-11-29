import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

const url = process.env.TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (!["postgres:", "postgresql:"].includes(target.protocol) || target.hostname !== "127.0.0.1" || target.searchParams.has("host")) {
    throw new Error("PostgreSQL loopback isolé requis");
  }
}
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
if (!url) console.warn("[profile-c040] TEST_DATABASE_URL absente : tests PostgreSQL SKIPPÉS, profil C040 NON validé sur SQL réel.");

describe.skipIf(!url)("profil d'un membre (C040) : les rubriques relues par un autre membre", () => {
  let db: PrismaClient;
  let levels: typeof import("./game-levels");
  let access: typeof import("./community-isolation");
  const scope = "c040-" + randomUUID();
  const id = (name: string) => scope + "-" + name;
  const names = ["owner", "viewer", "stranger", "hidden"];
  const community = scope + "-c1";
  const otherCommunity = scope + "-c2";

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    levels = await import("./game-levels");
    access = await import("./community-isolation");
  });
  async function clean() {
    await db.sessionAttendance.deleteMany({ where: { userId: { in: names.map(id) } } });
    await db.session.deleteMany({ where: { createdById: { in: names.map(id) } } });
    await db.tierlistEntry.deleteMany({ where: { userId: { in: names.map(id) } } });
    await db.userGameLevel.deleteMany({ where: { userId: { in: names.map(id) } } });
    await db.weeklyAvailability.deleteMany({ where: { userId: { in: names.map(id) } } });
    await db.userGame.deleteMany({ where: { userId: { in: names.map(id) } } });
    await db.game.deleteMany({ where: { id: { startsWith: scope } } });
    await db.userProfileVisibility.deleteMany({ where: { userId: { in: names.map(id) } } });
    await db.membership.deleteMany({ where: { userId: { in: names.map(id) } } });
    await db.user.deleteMany({ where: { id: { in: names.map(id) } } });
    await db.community.deleteMany({ where: { id: { in: [community, otherCommunity] } } });
  }
  afterAll(async () => { if (db) { await clean(); await db.$disconnect(); } vi.unstubAllEnvs(); });
  beforeEach(async () => {
    vi.stubEnv("GAME_LEVELS_ENABLED", "true");
    vi.stubEnv("GAME_LEVELS_MATCHMAKING_ENABLED", "true");
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    vi.stubEnv("POTES_FRIENDS_ENABLED", "false");
    await clean();
    await db.community.create({ data: { id: community, slug: community, name: "Serveur 1", status: "ACTIVE" } });
    await db.community.create({ data: { id: otherCommunity, slug: otherCommunity, name: "Serveur 2", status: "ACTIVE" } });
    await db.user.createMany({ data: names.map((name) => ({ id: id(name), discordId: id(name), discordName: name })) });
    for (const name of ["owner", "viewer", "hidden"]) await db.membership.create({ data: { userId: id(name), communityId: community, status: "ACTIVE" } });
    await db.membership.create({ data: { userId: id("stranger"), communityId: otherCommunity, status: "ACTIVE" } });
  });

  it("C040 — bibliothèque, plateformes, niveaux, dispos, préférences, tier list et historique sont relus par un autre membre", async () => {
    const games = [
      { id: scope + "-g1", name: "Hades II" },
      { id: scope + "-g2", name: "Deep Rock Galactic" },
      { id: scope + "-g3", name: "Valheim" },
    ];
    await db.game.createMany({ data: games.map((game) => ({ ...game, source: "MANUAL" as const, addedById: id("owner") })) });
    await db.userGame.createMany({ data: [
      { userId: id("owner"), gameId: games[0].id, owned: true },
      { userId: id("owner"), gameId: games[1].id, owned: true },
      { userId: id("owner"), gameId: games[2].id, owned: false },
    ] });
    await db.user.update({ where: { id: id("owner") }, data: {
      availablePlatforms: ["WINDOWS", "SWITCH"], inputDevices: ["CONTROLLER"], microphoneAvailable: true,
      languages: ["FR"], playHabits: ["WEEKEND"], communityPreferences: ["CHILL"],
    } });
    await db.userGameLevel.createMany({ data: [
      { userId: id("owner"), gameId: games[0].id, level: "CONFIRME" },
      { userId: id("owner"), gameId: games[1].id, level: "DEBUTANT" },
    ] });
    await db.weeklyAvailability.createMany({ data: [
      { userId: id("owner"), dayOfWeek: 2, startTime: "20:00", endTime: "23:00" },
      { userId: id("owner"), dayOfWeek: 6, startTime: "14:00", endTime: "18:00" },
    ] });
    await db.tierlistEntry.createMany({ data: [
      { userId: id("owner"), gameId: games[0].id, tier: "S" },
      { userId: id("owner"), gameId: games[2].id, tier: "D" },
    ] });
    const session = await db.session.create({
      data: { date: new Date(Date.now() - 7 * 86_400_000), createdById: id("owner"), communityId: community, status: "SCHEDULED" },
    });
    await db.sessionAttendance.create({ data: { sessionId: session.id, communityId: community, userId: id("owner"), present: true } });

    // Fiche lue par un autre membre : mêmes lectures que `/potes/[id]` (bibliothèque, équipement, dispos, tier list).
    const library = await db.userGame.findMany({
      where: { userId: id("owner"), owned: true }, include: { game: true }, orderBy: { game: { name: "asc" } },
    });
    expect(library.map((row) => row.game.name)).toEqual(["Deep Rock Galactic", "Hades II"]);

    const owner = await db.user.findUniqueOrThrow({ where: { id: id("owner") } });
    expect([owner.availablePlatforms, owner.inputDevices, owner.microphoneAvailable])
      .toEqual([["WINDOWS", "SWITCH"], ["CONTROLLER"], true]);
    expect([owner.languages, owner.playHabits, owner.communityPreferences])
      .toEqual([["FR"], ["WEEKEND"], ["CHILL"]]);

    // Niveaux : lisibles par un membre, jamais par un membre d'une autre communauté.
    expect(await levels.listVisibleGameLevels(id("viewer"), id("owner")))
      .toEqual([{ gameId: games[1].id, gameName: "Deep Rock Galactic", level: "DEBUTANT" }, { gameId: games[0].id, gameName: "Hades II", level: "CONFIRME" }]);
    expect(await levels.listVisibleGameLevels(id("stranger"), id("owner"))).toEqual([]);

    const availability = await db.weeklyAvailability.findMany({ where: { userId: id("owner") }, orderBy: [{ dayOfWeek: "asc" }] });
    expect(availability.map((slot) => [slot.dayOfWeek, slot.startTime, slot.endTime]))
      .toEqual([[2, "20:00", "23:00"], [6, "14:00", "18:00"]]);

    const tierlist = await db.tierlistEntry.findMany({ where: { userId: id("owner") }, include: { game: true } });
    expect(Object.fromEntries(tierlist.map((entry) => [entry.game.name, entry.tier]))).toEqual({ "Hades II": "S", Valheim: "D" });

    const history = await db.sessionAttendance.findMany({ where: { userId: id("owner"), present: true }, select: { sessionId: true } });
    expect(history.map((row) => row.sessionId)).toEqual([session.id]);

    // Profil masqué : la fiche et les niveaux disparaissent, sans distinguer « masqué » d'« inconnu ».
    await db.userProfileVisibility.create({ data: { userId: id("owner"), visibility: "HIDDEN" } });
    expect(await access.getPoteAccess(id("viewer"), id("owner"))).toBe("none");
    expect(await levels.listVisibleGameLevels(id("viewer"), id("owner"))).toEqual([]);
  });
});
