import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Une soirée prévue plus de 2 h plus tard ne se termine pas et ne reçoit pas de résultats (heure de Paris injectée). */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({
  user: { id: "" },
  redirect: vi.fn((location: string) => { throw new Error(`REDIRECT:${location}`); }),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: vi.fn(async () => mocks.user) }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: vi.fn(() => true) }));
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn() }));
vi.mock("@/lib/discord-badge-unlocked", () => ({ announceBadgeUnlocked: vi.fn() }));
vi.mock("@/lib/community-announce", () => ({ postToCommunity: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (TEST_DATABASE_URL && new URL(TEST_DATABASE_URL).hostname !== "127.0.0.1") throw new Error("Postgres local 127.0.0.1 uniquement");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[session-finish] Postgres local absent : tests SKIPPÉS.");

// 10 juin 2031, 16:00 UTC = 18:00 à Paris. Les dates de soirée sont en heure murale de Paris.
const NOW = new Date("2031-06-10T16:00:00Z");
const wall = (time: string, day = "2031-06-10") => new Date(`${day}T${time}:00Z`);

describe.skipIf(!TEST_DATABASE_URL)("terminer une soirée trop tôt : refus côté serveur, Postgres local", () => {
  let db: import("@prisma/client").PrismaClient;
  let lifecycle: typeof import("../app/sessions/actions/session-lifecycle");
  let results: typeof import("../app/sessions/actions/results");
  let sessions: typeof import("./sessions");
  let communityId: string;
  let gameId: string;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma;
    lifecycle = await import("../app/sessions/actions/session-lifecycle");
    results = await import("../app/sessions/actions/results");
    sessions = await import("./sessions");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "false");
    await db.$executeRawUnsafe('TRUNCATE "Debt", "SessionAttendance", "SessionResult", "XpEvent", "LevelUpEvent", "Vote", "Proposal", "Session", "GroupSessionStats", "GroupGameStat", "GroupActiveWeek", "CommunityMemberStats", "Membership", "Game", "User", "Community" CASCADE');
    (await import("./default-community")).resetDefaultCommunityIdCache();
    communityId = (await db.community.create({ data: { slug: "default", name: "default", status: "ACTIVE" } })).id;
    for (const name of ["creator", "present"]) {
      ids[name] = (await db.user.create({ data: { discordId: name, discordName: name } })).id;
      await db.membership.create({ data: { communityId, userId: ids[name], status: "ACTIVE" } });
    }
    mocks.user.id = ids.creator;
    gameId = (await db.game.create({ data: { name: "Jeu", source: "MANUAL", addedById: ids.creator } })).id;
  });

  async function soiree(date: Date, status: "SCHEDULED" | "DONE" = "SCHEDULED") {
    const session = await db.session.create({ data: { date, decidedTime: date, status, decidedGameId: gameId, createdById: ids.creator, communityId } });
    const proposal = await db.proposal.create({ data: { sessionId: session.id, gameId, proposedById: ids.creator } });
    await db.vote.create({ data: { proposalId: proposal.id, userId: ids.present } });
    return session.id;
  }
  const form = (sessionId: string) => {
    const data = new FormData();
    data.set("sessionId", sessionId);
    data.set(`present-${ids.present}`, "1");
    data.set(`placement-${ids.present}`, "1");
    return data;
  };
  const statusOf = async (id: string) => (await db.session.findUniqueOrThrow({ where: { id } })).status;
  const nothingPaid = async () => {
    expect(await db.sessionResult.count()).toBe(0);
    expect(await db.sessionAttendance.count()).toBe(0);
    expect(await db.xpEvent.count()).toBe(0);
    expect(await db.groupSessionStats.count()).toBe(0);
    expect(await db.debt.count()).toBe(0);
  };

  it.each([["demain", wall("20:00", "2031-06-11")], ["dans 2 h 01", wall("20:01")]])(
    "bouton web, soirée %s : refusée avec un message, rien n'est écrit",
    async (_label, date) => {
      const id = await soiree(date);
      await expect(lifecycle.markSessionDoneAction(form(id))).rejects.toThrow(`REDIRECT:/sessions/${id}?error=soiree_a_venir`);
      expect(await statusOf(id)).toBe("SCHEDULED");
      await nothingPaid();
    },
  );

  it("markSessionDone appelé directement (double appel compris) refuse aussi", async () => {
    const id = await soiree(wall("20:00", "2031-06-11"));
    await Promise.all([sessions.markSessionDone(id), sessions.markSessionDone(id)]);
    expect(await statusOf(id)).toBe("SCHEDULED");
    await nothingPaid();
  });

  it("résultats d'une soirée future déjà marquée terminée : refusés, rien n'est versé", async () => {
    const id = await soiree(wall("20:00", "2031-06-11"), "DONE");
    await expect(results.submitSessionResultsAction(form(id))).rejects.toThrow(`REDIRECT:/sessions/${id}?error=soiree_a_venir`);
    await nothingPaid();
  });

  it("dans 2 h pile : on peut terminer puis saisir les résultats", async () => {
    const id = await soiree(wall("20:00"));
    await lifecycle.markSessionDoneAction(form(id)).catch((error: Error) => expect(error.message).toContain("REDIRECT:"));
    expect(await statusOf(id)).toBe("DONE");
    await results.submitSessionResultsAction(form(id)).catch((error: Error) => expect(error.message).toContain("/resultats"));
    expect(await db.sessionResult.count()).toBe(1);
  });

  it("le cron termine toujours les soirées passées et laisse les futures", async () => {
    const past = await soiree(wall("08:00"));
    const future = await soiree(wall("20:00", "2031-06-11"));
    await sessions.closeOverdueScheduledSessions();
    expect(await statusOf(past)).toBe("DONE");
    expect(await statusOf(future)).toBe("SCHEDULED");
  });
});
