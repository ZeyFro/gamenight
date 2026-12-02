import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getScopedPrisma: vi.fn(),
  requestProjectMemberSync: vi.fn(),
  createNotification: vi.fn(),
}));

vi.mock("@/lib/community-scoped-client", () => ({ getScopedPrisma: mocks.getScopedPrisma }));
vi.mock("@/lib/community-isolation", () => ({ isMemberOfCommunity: vi.fn() }));
vi.mock("@/lib/community-channels", () => ({ pickCreationCommunityId: vi.fn() }));
vi.mock("@/lib/default-community", () => ({ getDefaultCommunityId: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createNotification: mocks.createNotification }));
vi.mock("@/lib/project-space-queue", () => ({
  enqueueProjectSync: vi.fn(),
  requestProjectMemberSync: mocks.requestProjectMemberSync,
}));

import { decideProjectEntry } from "./projects";

describe("C083 — validation d'une candidature et fil privé", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("PROJECT_ORGANIZER_ENABLED", "true");
    mocks.getScopedPrisma.mockResolvedValue({
      projectEntry: {
        findUnique: vi.fn().mockResolvedValue({
          id: "entry-1",
          userId: "participant-1",
          status: "PENDING",
          project: {
            id: "project-1",
            name: "Projet test",
            status: "OPEN",
            endsAt: new Date("2027-01-01T00:00:00Z"),
            organizerId: "organizer-1",
            maxEntries: null,
            communityId: "community-1",
          },
        }),
        count: vi.fn().mockResolvedValue(0),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    });
  });

  it("met en file la synchronisation du premier participant accepté", async () => {
    await expect(decideProjectEntry("organizer-1", "community-1", "entry-1", "ACCEPT"))
      .resolves.toEqual({ ok: true });

    expect(mocks.requestProjectMemberSync).toHaveBeenCalledOnce();
    expect(mocks.requestProjectMemberSync).toHaveBeenCalledWith({
      projectId: "project-1",
      communityId: "community-1",
      userId: "participant-1",
    });
  });
});
