import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** #1100 : une livraison ré-armée reprend place À LA FIN de la file, derrière une annonce arrivée avant le nouveau clic. */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

describe.skipIf(!TEST_DATABASE_URL)("ordre de la file après un ré-armement", () => {
  let db: import("@prisma/client").PrismaClient;
  let queue: typeof import("./notification-delivery");

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    queue = await import("./notification-delivery");
  });
  afterAll(async () => { await db.$disconnect(); });
  beforeEach(async () => { await db.$executeRawUnsafe(`TRUNCATE "NotificationDelivery", "NotificationEvent" CASCADE`); });

  async function enqueue(sourceId: string, rearm = false) {
    const event = await queue.createNotificationEvent({ category: "ADMIN", eventType: "ADMIN_TEST", sourceId, occurrence: "one", payload: {} });
    return queue.enqueueDelivery({ eventId: event.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND", rearm, recipientKey: sourceId, targetSlot: `slot:${sourceId}` });
  }

  it("l'annonce arrivée avant le nouveau clic part avant la livraison ré-armée", async () => {
    const role = await enqueue("role", true);
    await db.notificationDelivery.update({ where: { id: role.id }, data: { status: "SENT" } });
    const announce = await enqueue("annonce");

    const again = await enqueue("role", true);

    expect(again.id).toBe(role.id);
    expect(again.status).toBe("PENDING");
    expect(again.sequence).toBeGreaterThan(announce.sequence);
  });
});
