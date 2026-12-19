import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const getCurrentUserMock = vi.hoisted(() => vi.fn());
const deleteSessionGalleryBlobs = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("@/lib/current-user", () => ({ getCurrentUser: getCurrentUserMock }));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => true,
  RATE_LIMIT_MESSAGE: "limite",
  RATE_LIMIT_ERROR_KEY: "limite",
}));
vi.mock("@/lib/session-gallery", () => ({ deleteSessionGalleryBlobs }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) {
  console.warn("[session-lifecycle.delete.integration] TEST_DATABASE_URL absente — suite ignorée.");
}

/**
 * Parcours réel annulation → suppression d'une soirée, via les server actions
 * (auth simulée, PostgreSQL réel, aucun appel Discord) : c'est la partie que
 * `session-lifecycle.delete.test.ts` ne couvre pas (Prisma mocké) et que
 * `session-announce.integration.test.ts` simule (transaction recopiée).
 *
 * Vérifie qu'après suppression il ne reste AUCUNE ligne liée (proposition,
 * vote, invitation, média de galerie), que le fichier de galerie est bien
 * confié au nettoyage, que l'intention de supprimer le fil Discord est enfilée
 * une seule fois, et qu'une autre soirée n'est pas touchée.
 */
describe.skipIf(!TEST_DATABASE_URL)("parcours annulation → suppression d'une soirée (Postgres réel)", () => {
  type Db = import("@prisma/client").PrismaClient;
  type Action = (data: FormData) => Promise<unknown>;
  let db: Db;
  const COMMUNITY = "flow-community";
  const CREATOR = "flow-creator";

  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };

  /** Les actions terminent par `redirect()` (simulé) : toute autre erreur remonte. */
  async function run(action: Action, data: FormData) {
    getCurrentUserMock.mockResolvedValue({
      id: CREATOR,
      discordId: "flow-discord",
      discordName: "Créateur",
      activeCommunityId: COMMUNITY,
    });
    try {
      await action(data);
    } catch (error) {
      if (!(error instanceof Error) || !error.message.startsWith("REDIRECT:")) throw error;
    }
  }

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as Db;
  });
  afterAll(async () => {
    await db?.$disconnect();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(async () => {
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "true");
    deleteSessionGalleryBlobs.mockClear();
    await db.$executeRawUnsafe(
      'TRUNCATE "SessionGalleryMedia", "NotificationDelivery", "NotificationEvent", "SessionInvite", "Vote", "Proposal", "Session", "Membership", "Community", "Game", "User" CASCADE'
    );
    await db.community.create({
      data: { id: COMMUNITY, slug: "flow", name: "Flow", status: "ACTIVE" },
    });
    await db.user.create({ data: { id: CREATOR, discordId: "flow-discord", discordName: "Créateur", activeCommunityId: COMMUNITY } });
    await db.membership.create({ data: { userId: CREATOR, communityId: COMMUNITY, status: "ACTIVE", role: "MEMBER" } });
  });

  async function makeSession(id: string, name: string) {
    return db.session.create({
      data: {
        id,
        name,
        date: new Date("2027-01-15T20:00:00.000Z"),
        votingDeadline: new Date("2027-01-14T20:00:00.000Z"),
        status: "VOTING",
        createdById: CREATOR,
        communityId: COMMUNITY,
        announceViaBot: true,
      },
    });
  }

  it("annule sans supprimer, puis supprime la soirée et tout ce qui en dépend", async () => {
    const { cancelSessionAction, deleteSessionAction } = await import("./session-lifecycle");
    const session = await makeSession("flow-session", "[TEST] Parcours");
    const other = await makeSession("flow-other", "[TEST] Témoin");
    const game = await db.game.create({ data: { name: "Jeu parcours", source: "MANUAL", addedById: CREATOR } });
    const proposal = await db.proposal.create({ data: { sessionId: session.id, gameId: game.id, proposedById: CREATOR } });
    await db.proposal.create({ data: { sessionId: other.id, gameId: game.id, proposedById: CREATOR } });
    await db.vote.create({ data: { proposalId: proposal.id, userId: CREATOR } });
    await db.sessionInvite.create({
      data: { sessionId: session.id, userId: CREATOR, invitedById: CREATOR, status: "ACTIVE" },
    });
    await db.sessionGalleryMedia.create({
      data: {
        sessionId: session.id,
        uploadedById: CREATOR,
        pathname: "sessions/flow/photo.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 1024,
      },
    });

    await run(cancelSessionAction, form({ sessionId: session.id }));

    // Annuler ne supprime rien : la ligne reste, seule la galerie reste en place.
    expect(await db.session.findUnique({ where: { id: session.id } })).toMatchObject({ status: "CANCELLED" });
    expect(deleteSessionGalleryBlobs).not.toHaveBeenCalled();
    expect(await db.proposal.count({ where: { sessionId: session.id } })).toBe(1);

    const sentCardsEvent = await db.notificationEvent.create({
      data: { category: "SESSION", eventType: "SESSION_CREATED", sourceId: session.id, communityId: COMMUNITY },
    });
    await db.notificationDelivery.createMany({
      data: [
        { eventId: sentCardsEvent.id, transport: "BOT", channel: "DISCORD_CHANNEL", operation: "SEND", recipientKey: "channel", targetSlot: `default-guild:SESSION:${session.id}:announce`, status: "SENT", discordMessageId: "announce-message", discordThreadId: "announce-thread" },
        { eventId: sentCardsEvent.id, transport: "BOT", channel: "DISCORD_CHANNEL", operation: "SEND", recipientKey: "channel", targetSlot: `default-guild:SESSION:${session.id}:public-card`, status: "SENT", discordMessageId: "public-message", discordChannelId: "public-channel" },
      ],
    });

    await run(deleteSessionAction, form({ sessionId: session.id }));

    // La soirée et TOUTES ses dépendances ont disparu.
    expect(await db.session.findUnique({ where: { id: session.id } })).toBeNull();
    expect(await db.proposal.count({ where: { sessionId: session.id } })).toBe(0);
    expect(await db.vote.count({ where: { proposalId: proposal.id } })).toBe(0);
    expect(await db.sessionInvite.count({ where: { sessionId: session.id } })).toBe(0);
    expect(await db.sessionGalleryMedia.count({ where: { sessionId: session.id } })).toBe(0);

    // Le fichier de galerie est confié au nettoyage de stockage, une seule fois.
    expect(deleteSessionGalleryBlobs).toHaveBeenCalledTimes(1);
    expect(deleteSessionGalleryBlobs).toHaveBeenCalledWith(["sessions/flow/photo.jpg"]);

    // L'intention de supprimer le fil Discord est enfilée une seule fois (B05).
    const threadDeletes = await db.notificationDelivery.findMany({
      where: { targetSlot: `default-guild:SESSION:${session.id}:thread-delete` },
    });
    expect(threadDeletes).toHaveLength(1);
    expect(threadDeletes[0]).toMatchObject({ status: "PENDING", recipientKey: "channel" });
    const removedEvent = await db.notificationEvent.findFirst({
      where: { sourceId: session.id, eventType: "SESSION_REMOVED" },
    });
    expect(removedEvent).not.toBeNull();
    const cardEdits = await db.notificationDelivery.findMany({
      where: { eventId: removedEvent!.id, operation: "EDIT" },
      orderBy: { targetSlot: "asc" },
    });
    expect(cardEdits.map((delivery) => delivery.targetSlot)).toEqual([
      `default-guild:SESSION:${session.id}:announce`,
      `default-guild:SESSION:${session.id}:public-card`,
    ]);
    expect(removedEvent?.payload).toMatchObject({ cardMessages: expect.arrayContaining([
      { targetSlot: `default-guild:SESSION:${session.id}:announce`, messageId: "announce-message", channelId: "announce-thread" },
      { targetSlot: `default-guild:SESSION:${session.id}:public-card`, messageId: "public-message", channelId: "public-channel" },
    ]) });

    // Aucune ligne de l'autre soirée n'a bougé.
    expect(await db.session.findUnique({ where: { id: other.id } })).toMatchObject({ id: other.id, status: "VOTING" });
    expect(await db.proposal.count({ where: { sessionId: other.id } })).toBe(1);
  });

  it("refuse la suppression d'une soirée d'un autre créateur, sans rien supprimer", async () => {
    const { deleteSessionAction } = await import("./session-lifecycle");
    const session = await makeSession("flow-forbidden", "[TEST] Intouchable");
    await db.user.create({ data: { id: "flow-other-user", discordId: "flow-other-discord", discordName: "Autre", activeCommunityId: COMMUNITY } });
    await db.membership.create({ data: { userId: "flow-other-user", communityId: COMMUNITY, status: "ACTIVE", role: "MEMBER" } });

    getCurrentUserMock.mockResolvedValue({
      id: "flow-other-user",
      discordId: "flow-other-discord",
      discordName: "Autre",
      activeCommunityId: COMMUNITY,
    });
    await deleteSessionAction(form({ sessionId: session.id }));

    expect(await db.session.findUnique({ where: { id: session.id } })).toMatchObject({ id: session.id });
    expect(await db.notificationDelivery.count({ where: { targetSlot: { contains: session.id } } })).toBe(0);
    expect(deleteSessionGalleryBlobs).not.toHaveBeenCalled();
  });
});
