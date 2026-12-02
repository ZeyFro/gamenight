import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  destination: vi.fn(),
  event: vi.fn(),
  delivery: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/community-channels", () => ({ resolveSessionAnnounceConfig: mocks.destination }));
vi.mock("@/lib/notification-delivery", () => ({
  createNotificationEvent: mocks.event,
  enqueueDelivery: mocks.delivery,
}));

import { enqueueProjectSync, projectQueueEnabled } from "./project-space-queue";

const GUILD = "100000000000000001";

function enableAll() {
  vi.stubEnv("PROJECT_ORGANIZER_ENABLED", "true");
  vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "true");
  vi.stubEnv("DISCORD_BOT_TOKEN", "faux-jeton");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.destination.mockResolvedValue({ guildId: GUILD });
  mocks.event.mockResolvedValue({ id: "event-1" });
  mocks.delivery.mockResolvedValue({ id: "delivery-1" });
});

afterEach(() => vi.unstubAllEnvs());

describe("enqueueProjectSync (C003/B02)", () => {
  it("ré-arme le créneau fixe du fil de projet au lieu de créer un second SEND", async () => {
    enableAll();
    const now = new Date("2026-12-02T10:00:00Z");
    expect(await enqueueProjectSync({ projectId: "project-1", communityId: "c1", intent: "provision" }, now.getTime())).toBe("queued");
    expect(await enqueueProjectSync({ projectId: "project-1", communityId: "c1", intent: "provision" }, now.getTime() + 11 * 60_000)).toBe("queued");

    // Deux fenêtres de 10 min produisent deux événements distincts…
    expect(mocks.event).toHaveBeenCalledTimes(2);
    // …mais un seul message physique par créneau : la ligne existante est ré-armée.
    for (const [input] of mocks.delivery.mock.calls) {
      expect(input).toMatchObject({ operation: "SEND", rearm: true, targetSlot: `${GUILD}:ADMIN:project-1:project-provision` });
    }
  });

  it("file fermée : ni événement ni livraison", async () => {
    expect(projectQueueEnabled({} as NodeJS.ProcessEnv)).toBe(false);
    expect(await enqueueProjectSync({ projectId: "project-1", communityId: "c1", intent: "archive" })).toBe("disabled");
    expect(mocks.event).not.toHaveBeenCalled();
    expect(mocks.delivery).not.toHaveBeenCalled();
  });
});
