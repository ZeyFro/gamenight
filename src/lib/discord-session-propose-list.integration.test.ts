import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/discord-rest", () => ({ editSetupResponse: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[discord-session-propose-list] Postgres absent : test SKIPPÉ.");
/**
 * Production du 24/11/2026 : « /soiree creer jeu:Deadlock » répondait « jeu proposé : Deadlock », puis « /soiree liste » affichait
 * « jeu à définir ». Le jeu est bien une proposition de la soirée ; la liste doit la montrer tant que le vote n'a rien décidé.
 */
describe.skipIf(!TEST_DATABASE_URL)("/soiree creer puis /soiree liste : le jeu proposé apparaît", () => {
  let db: import("@prisma/client").PrismaClient;
  const ids: Record<string, string> = {};
  beforeAll(async () => { db = (await import("@/lib/prisma")).prisma as unknown as typeof db; });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "true");
    await db.$executeRawUnsafe('TRUNCATE "User", "Game", "Community" CASCADE');
    (await import("./default-community")).resetDefaultCommunityIdCache();
    ids.community = (await db.community.create({ data: { slug: "default", name: "The Tower", status: "ACTIVE", discordGuildId: "guild-tower" } })).id;
    ids.me = (await db.user.create({ data: { discordId: "me", discordName: "moi" } })).id;
    await db.membership.create({ data: { userId: ids.me, communityId: ids.community, status: "ACTIVE" } });
    await db.user.update({ where: { id: ids.me }, data: { activeCommunityId: ids.community } });
    await db.game.create({ data: { name: "Deadlock", source: "MANUAL", addedById: ids.me } });
  });

  it("le message dit « proposé au vote » et la liste montre « Deadlock (proposé) », pas « jeu à définir »", async () => {
    const { createSessionFromDiscord, loadUpcomingSessions, renderSessionList } = await import("./discord-session-commands");
    const date = new Date(Date.now() + 5 * 86_400_000);
    const day = date.toISOString().slice(0, 10);
    const created = await createSessionFromDiscord({ userId: ids.me, communityId: ids.community, gameQuery: "Deadlock", dateStr: day, timeStr: "21:00", places: null });
    expect(created.status).toBe("CREATED");
    expect(await db.proposal.count({ where: { game: { name: "Deadlock" } } })).toBe(1);
    const sessions = await loadUpcomingSessions({ userId: ids.me, communityId: ids.community });
    expect(sessions).toHaveLength(1);
    expect(sessions[0].proposedGames).toEqual(["Deadlock"]);
    const text = renderSessionList(sessions, "The Tower");
    expect(text).toContain("Deadlock (proposé)");
    expect(text).not.toContain("jeu à définir");
  });

  it("depuis /assistant (R10) : jeu déjà reconnu ou absent, et invités avec accès à la soirée", async () => {
    const { createSessionFromDiscord } = await import("./discord-session-commands");
    const guest = (await db.user.create({ data: { discordId: "paul", discordName: "Paul" } })).id;
    await db.membership.create({ data: { userId: guest, communityId: ids.community, status: "ACTIVE" } });
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const created = await createSessionFromDiscord({ userId: ids.me, communityId: ids.community, gameQuery: "", gameId: null, guestIds: [guest], dateStr: day, timeStr: "21:00", places: null });
    expect(created).toMatchObject({ status: "CREATED", game: null });
    expect(await db.proposal.count()).toBe(0);
    expect(await db.sessionInvite.count({ where: { userId: guest } })).toBe(1);
  });

  it("la même interaction Discord reçue deux fois ne crée qu'une soirée (#1159)", async () => {
    const { createSessionFromDiscord } = await import("./discord-session-commands");
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const input = { userId: ids.me, communityId: ids.community, gameQuery: "Deadlock", dateStr: day, timeStr: "21:00", places: null, interactionId: "123456789012345678" };
    const [first, second] = await Promise.all([createSessionFromDiscord(input), createSessionFromDiscord(input)]);
    expect([first.status, second.status]).toEqual(["CREATED", "CREATED"]);
    expect(second).toEqual(first);
    expect(await db.session.count()).toBe(1);
    expect(await db.proposal.count()).toBe(1);
    expect((await db.rateLimitWindow.findMany({ where: { key: { contains: ids.me } } })).map(({ count }) => count)).toEqual([1]);
    // Une autre commande reste une autre soirée.
    await createSessionFromDiscord({ ...input, interactionId: "123456789012345679" });
    expect(await db.session.count()).toBe(2);
  });
});
