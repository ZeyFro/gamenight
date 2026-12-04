import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { wallClockNow } from "@/lib/wallclock";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[discord-activity-today] TEST_DATABASE_URL absente — SKIPÉ.");

type TodaySession = { id: string; title: string; time: string; gameName: string | null; registeredPlayers: number };
type Payload = { games: Array<{ id: string; name: string; votes: number }>; selectedGameId: string | null; todaySession: TodaySession | null };

const todayAt = (hours: number, minutes = 0) => {
  const now = wallClockNow();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hours, minutes));
};
const dayOffset = (days: number, hours = 20) => new Date(todayAt(hours).getTime() + days * 24 * 60 * 60 * 1000);

describe.skipIf(!TEST_DATABASE_URL)("Activity Discord : la soirée du jour (C099)", () => {
  let db: import("@prisma/client").PrismaClient;
  let get: typeof import("./route").GET;
  let post: typeof import("./route").POST;
  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as typeof db;
    ({ GET: get, POST: post } = await import("./route"));
  });
  afterAll(async () => { await db.$disconnect(); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  beforeEach(async () => {
    vi.stubEnv("DISCORD_GAME_VOTE_ACTIVITY_ENABLED", "true");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("SESSION_VISIBILITY_ENABLED", "true");
    await db.$executeRawUnsafe('TRUNCATE "DiscordActivityGameVote", "Vote", "Proposal", "SessionSeat", "Session", "Community", "Game", "User" CASCADE');
    await db.community.createMany({ data: [
      { id: "a", slug: "default", name: "A", status: "ACTIVE" },
      { id: "b", slug: "autre", name: "B", status: "ACTIVE" },
    ] });
    await db.user.createMany({ data: [["alice", "disc-alice"], ["bob", "disc-bob"], ["carla", "disc-carla"]].map(([id, discordId]) => ({ id, discordId, discordName: id })) });
    await db.membership.createMany({ data: ["alice", "bob", "carla"].map((userId) => ({ communityId: "a", userId, status: "ACTIVE" as const })) });
    await db.game.createMany({ data: [
      { id: "coop", name: "Deep Rock", source: "MANUAL", addedById: "alice", isCoop: true },
      { id: "solo", name: "Solo", source: "MANUAL", addedById: "alice", isCoop: false },
    ] });
  });

  const asDiscordUser = (userId: string) => vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("discord.com/api/users/@me")) return new Response(JSON.stringify({ id: `disc-${userId}` }), { status: 200, headers: { "Content-Type": "application/json" } });
    throw new Error(`appel réseau inattendu : ${url}`);
  }));
  const call = async (userId = "alice") => {
    asDiscordUser(userId);
    const response = await get(new Request("http://localhost/api/discord/activity/votes", { headers: { authorization: "Bearer test-token", "x-discord-activity-instance": "instance-1" } }));
    return { status: response.status, body: await response.json() as Payload };
  };
  const vote = async (userId: string, sessionId: string, gameId = "coop") => {
    asDiscordUser(userId);
    return post(new Request("http://localhost/api/discord/activity/votes", {
      method: "POST",
      headers: { authorization: "Bearer test-token", "x-discord-activity-instance": "instance-1", "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, gameId }),
    }));
  };
  const invite = (userId: string, status: "ACTIVE" | "REVOKED" = "ACTIVE") =>
    db.sessionInvite.create({ data: { sessionId: "s", userId, invitedById: "alice", status } });
  const session = (data: Partial<import("@prisma/client").Prisma.SessionUncheckedCreateInput>) => db.session.create({
    data: { id: "s", communityId: "a", createdById: "alice", status: "SCHEDULED", date: todayAt(20), ...data },
  });

  it("sert la soirée du jour en tête : titre, heure, jeu retenu et joueurs confirmés", async () => {
    await session({ name: "Soirée des potes", decidedGameId: "coop", attendanceCapacity: 4 });
    await db.sessionSeat.createMany({ data: [
      { sessionId: "s", userId: "alice", status: "CONFIRMED" },
      { sessionId: "s", userId: "bob", status: "CONFIRMED" },
      { sessionId: "s", userId: "carla", status: "WAITLIST" },
    ] });
    const { status, body } = await call();
    expect(status).toBe(200);
    expect(body.todaySession).toEqual({ id: "s", title: "Soirée des potes", time: "20:00", gameName: "Deep Rock", registeredPlayers: 2 });
    expect(body.games.map((game) => game.id)).toEqual(["coop"]);
  });

  it("sans capacité activée, les inscrits sont les votants distincts du vote de jeu", async () => {
    await session({ date: todayAt(21, 30) });
    await invite("bob");
    await db.proposal.createMany({ data: [
      { id: "p1", sessionId: "s", gameId: "coop", proposedById: "alice" },
      { id: "p2", sessionId: "s", gameId: "solo", proposedById: "bob" },
    ] });
    // Bob vote deux fois (deux propositions) : les inscrits restent des personnes distinctes.
    await db.vote.createMany({ data: [{ proposalId: "p1", userId: "alice" }, { proposalId: "p1", userId: "bob" }, { proposalId: "p2", userId: "bob" }] });
    const { body } = await call("bob");
    expect(body.todaySession).toEqual({ id: "s", title: "Soirée du jour", time: "21:30", gameName: null, registeredPlayers: 2 });
  });

  it("ne révèle aucune donnée privée à un membre non invité et refuse son vote", async () => {
    await session({ visibility: "PRIVATE", name: "Secret", decidedGameId: "coop" });
    expect((await call("bob")).body).toEqual({ games: [], selectedGameId: null, todaySession: null });
    expect((await vote("bob", "s")).status).toBe(404);
    expect(await db.discordActivityGameVote.count()).toBe(0);
  });

  it("autorise le créateur et l'invité actif, puis refuse une invitation révoquée", async () => {
    await session({ visibility: "PRIVATE", name: "Privée" });
    await invite("bob");
    expect((await call("alice")).body.todaySession?.id).toBe("s");
    expect((await call("bob")).body.todaySession?.id).toBe("s");
    expect((await vote("bob", "s")).status).toBe(200);
    expect((await call("alice")).body.games[0]?.votes).toBe(1);
    expect((await call("carla")).body.todaySession).toBeNull();
    await db.sessionInvite.update({ where: { sessionId_userId: { sessionId: "s", userId: "bob" } }, data: { status: "REVOKED" } });
    expect((await call("bob")).body.todaySession).toBeNull();
    expect((await vote("bob", "s")).status).toBe(404);
    expect(await db.discordActivityGameVote.count()).toBe(1);
  });

  it("montre la soirée publique aux membres sans exposer les votes de la privée", async () => {
    await session({ visibility: "PRIVATE", date: todayAt(18), name: "Secret" });
    await session({ id: "public", visibility: "PUBLIC", date: todayAt(20), name: "Publique" });
    expect((await vote("alice", "s")).status).toBe(200);
    const { body } = await call("bob");
    expect(body.todaySession?.id).toBe("public");
    expect(body.games[0]?.votes).toBe(0);
    expect((await vote("bob", "s")).status).toBe(404);
    expect((await vote("bob", "public")).status).toBe(200);
    expect((await call("alice")).body.games[0]?.votes).toBe(1);
    vi.stubEnv("SESSION_VISIBILITY_ENABLED", "false");
    expect((await call("bob")).body.todaySession).toBeNull();
    expect((await vote("bob", "public")).status).toBe(404);
  });

  it("une soirée sur candidature exige une invitation ACTIVE", async () => {
    await session({ visibility: "APPLICATION" });
    await invite("bob", "REVOKED");
    expect((await call("bob")).body.todaySession).toBeNull();
    expect((await vote("bob", "s")).status).toBe(404);
    await db.sessionInvite.update({ where: { sessionId_userId: { sessionId: "s", userId: "bob" } }, data: { status: "ACTIVE" } });
    expect((await call("bob")).body.todaySession?.id).toBe("s");
  });

  it("ignore une soirée d'hier ou de demain, une autre communauté et une soirée annulée", async () => {
    await session({ id: "hier", date: dayOffset(-1) });
    expect((await call()).body.todaySession).toBeNull();
    await db.session.update({ where: { id: "hier" }, data: { date: dayOffset(1) } });
    expect((await call()).body.todaySession).toBeNull();
    await db.session.update({ where: { id: "hier" }, data: { date: todayAt(20), communityId: "b" } });
    expect((await call()).body.todaySession).toBeNull();
    await db.session.update({ where: { id: "hier" }, data: { communityId: "a", status: "CANCELLED" } });
    expect((await call()).body.todaySession).toBeNull();
  });

  it("prend la première soirée du jour quand il y en a plusieurs, et reste muette si l'interrupteur est éteint", async () => {
    await session({ id: "tard", name: "Tard", date: todayAt(23) });
    expect((await call()).body.todaySession?.title).toBe("Tard");
    await session({ id: "tot", name: "Tôt", date: todayAt(18) });
    expect((await call()).body.todaySession?.title).toBe("Tôt");
    vi.stubEnv("DISCORD_GAME_VOTE_ACTIVITY_ENABLED", "false");
    expect((await call()).status).toBe(404);
  });
});
