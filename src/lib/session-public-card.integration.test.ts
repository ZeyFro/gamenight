import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClaimedDelivery } from "./notification-delivery";
import { wallClockNow } from "./wallclock";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const listGuildRoles = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", async () => { const { PrismaClient } = await import("@prisma/client"); return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} }; });
// Aucun appel Discord réel : seule la liste des rôles du serveur est simulée.
vi.mock("@/lib/discord-rest", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/discord-rest")>()), listGuildRoles }));
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
if (!TEST_DATABASE_URL) console.warn("[session-public-card] TEST_DATABASE_URL absente — SKIPPÉ.");

const ROLE_ID = "900000000000000001";
const roles = (extra: object[] = []) => ({ ok: true, data: { roles: [{ id: ROLE_ID, name: "Coop", position: 1, permissions: "0", managed: false }, ...extra] } });

/**
 * Q19 (décision de Maxime : OUI) : ping du rôle de jeu à la création d'une soirée OUVERTE, seulement si un membre l'a demandé
 * (opt-in). Jamais pour une soirée privée, jamais @everyone ni @here, jamais un rôle autre que celui du jeu.
 */
describe.skipIf(!TEST_DATABASE_URL)("carte publique d une soirée PUBLIC (B01)", () => {
  let db: import("@prisma/client").PrismaClient;
  let announce: typeof import("./session-announce");
  beforeAll(async () => { db = (await import("@/lib/prisma")).prisma as typeof db; announce = await import("./session-announce"); });
  afterAll(async () => { await db.$disconnect(); });
  afterEach(() => { vi.unstubAllEnvs(); listGuildRoles.mockReset(); });
  beforeEach(async () => {
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true"); vi.stubEnv("COMMUNITY_CHANNELS_ENABLED", "true");
    vi.stubEnv("DISCORD_BOT_SESSION_ANNOUNCE_ENABLED", "true"); vi.stubEnv("DISCORD_BOT_TOKEN", "test-only");
    vi.stubEnv("DISCORD_BOT_GUILD_ID", "111"); vi.stubEnv("NOTIFICATION_CENTER_ENABLED", "true"); vi.stubEnv("SESSION_VISIBILITY_ENABLED", "true");
    listGuildRoles.mockResolvedValue(roles());
    await db.$executeRawUnsafe('TRUNCATE "NotificationEvent", "Community", "User", "Game" CASCADE');
    await db.community.create({ data: { id: "a", slug: "default", name: "A", status: "ACTIVE", discordGuildId: "111" } });
    await db.communityChannelConfig.create({ data: { communityId: "a", category: "SESSION", discordChannelId: "444", enabled: true } });
    await db.user.createMany({ data: ["host", "alice"].map((id, index) => ({ id, discordId: String(700 + index), discordName: id })) });
    await db.membership.createMany({ data: ["host", "alice"].map((userId) => ({ communityId: "a", userId, status: "ACTIVE" as const })) });
    await db.game.create({ data: { id: "g", name: "Coop", source: "MANUAL", addedById: "host" } });
    await db.session.create({ data: { id: "s", communityId: "a", createdById: "host", status: "VOTING", visibility: "PUBLIC", date: new Date(wallClockNow().getTime() + 86_400_000), announceViaBot: true, notifiedUserIds: ["host"] } });
    await db.proposal.create({ data: { id: "p", sessionId: "s", gameId: "g", proposedById: "host" } });
    await db.gamePingOptIn.create({ data: { userId: "alice", communityId: "a", gameId: "g" } });
  });
  const cards = (operation: "SEND" | "EDIT") => db.notificationDelivery.findMany({ where: { targetSlot: { endsWith: ":public-card" }, operation } });
  const resolve = async (operation: "SEND" | "EDIT") => {
    const [delivery] = await cards(operation);
    const event = await db.notificationEvent.findUniqueOrThrow({ where: { id: delivery.eventId } });
    return announce.sessionAnnounceResolver.resolve({ event, delivery: delivery as ClaimedDelivery, now: new Date() });
  };

  it("un seul SEND même rejoué, sans mention ; puis chaque changement ÉDITE le même message", async () => {
    await announce.syncSessionPublicCard("s", db);
    await announce.syncSessionPublicCard("s", db);
    expect(await cards("SEND")).toHaveLength(1);
    const send = await resolve("SEND");
    if (!send.eligible || send.action.kind !== "send_channel_message") throw new Error(JSON.stringify(send));
    expect(send.action.channelId).toBe("444");
    expect(send.action.message.content).toBe("");
    expect(send.action.message.allowedMentions).toEqual({ parse: [] });
    const sendRow = (await cards("SEND"))[0];
    await db.notificationDelivery.update({ where: { id: sendRow.id }, data: { status: "SENT", discordMessageId: "m1", discordChannelId: "444" } });
    await announce.enqueueSessionAnnounceUpdate("s", db);
    expect(await cards("SEND")).toHaveLength(1);
    const edit = await resolve("EDIT");
    if (!edit.eligible || edit.action.kind !== "edit_channel_message") throw new Error(JSON.stringify(edit));
    expect(edit.action).toMatchObject({ channelId: "444", messageId: "m1" });
  });

  it("passage en PUBLIC = carte immédiate ; sortie du PUBLIC ou annulation = édition neutre sans titre, date ni jeu", async () => {
    await db.session.update({ where: { id: "s" }, data: { visibility: "PRIVATE" } });
    await announce.syncSessionPublicCard("s", db);
    expect(await cards("SEND")).toHaveLength(0);
    await db.session.update({ where: { id: "s" }, data: { visibility: "PUBLIC" } });
    await announce.syncSessionPublicCard("s", db);
    expect(await cards("SEND")).toHaveLength(1);
    await db.notificationDelivery.update({ where: { id: (await cards("SEND"))[0].id }, data: { status: "SENT", discordMessageId: "m1", discordChannelId: "444" } });
    for (const data of [{ visibility: "APPLICATION" as const }, { visibility: "PUBLIC" as const, status: "CANCELLED" as const }]) {
      await db.notificationDelivery.deleteMany({ where: { targetSlot: { endsWith: ":public-card" }, operation: "EDIT" } });
      await db.session.update({ where: { id: "s" }, data });
      await announce.syncSessionPublicCard("s", db);
      const edit = await resolve("EDIT");
      if (!edit.eligible || edit.action.kind !== "edit_channel_message") throw new Error(JSON.stringify(edit));
      expect(edit.action.message.embeds).toEqual([{ description: "Cette soirée n'est plus ouverte au public.", color: 0x6b7280 }]);
    }
  });

  it("jamais pour une soirée privée, sur candidature ou flag éteint", async () => {
    await db.session.update({ where: { id: "s" }, data: { visibility: "PRIVATE" } });
    await announce.syncSessionPublicCard("s", db);
    await db.session.update({ where: { id: "s" }, data: { visibility: "APPLICATION" } });
    await announce.syncSessionPublicCard("s", db);
    await db.session.update({ where: { id: "s" }, data: { visibility: "PUBLIC" } });
    vi.stubEnv("SESSION_VISIBILITY_ENABLED", "false");
    await announce.syncSessionPublicCard("s", db);
    expect(await db.notificationDelivery.count({ where: { targetSlot: { endsWith: ":public-card" } } })).toBe(0);
  });
});
