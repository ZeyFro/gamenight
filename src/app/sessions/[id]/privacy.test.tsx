import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  findSession: vi.fn(),
  getSessionAccessRole: vi.fn(),
  getDiscoverableSessionPreview: vi.fn(),
  closeSessionIfDue: vi.fn(),
  finalizeSuperlativeVotingIfDue: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (location: string) => { throw new Error(`REDIRECT:${location}`); },
  notFound: () => { throw new Error("NOT_FOUND"); },
}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/prisma", () => ({ prisma: { session: { findUnique: mocks.findSession } } }));
vi.mock("@/lib/session-access", () => ({
  getSessionAccessRole: mocks.getSessionAccessRole,
  listActiveInvites: vi.fn(),
}));
vi.mock("@/lib/session-applications", () => ({
  getDiscoverableSessionPreview: mocks.getDiscoverableSessionPreview,
}));
vi.mock("@/components/sessions/DiscoverableSessions", () => ({
  DiscoverableSessionCard: () => null,
}));
vi.mock("@/lib/community-scoped-client", () => ({ getScopedPrisma: vi.fn(), scopedPrisma: vi.fn() }));
vi.mock("@/lib/sessions", () => ({
  closeSessionIfDue: mocks.closeSessionIfDue,
  getProposalAvailability: vi.fn(),
  isVotingOpen: vi.fn(),
  votingClosesAt: vi.fn(),
}));
vi.mock("@/lib/superlative-voting", () => ({
  finalizeSuperlativeVotingIfDue: mocks.finalizeSuperlativeVotingIfDue,
  getWinningProposalParticipants: vi.fn(),
}));

import SessionDetailPage from "./page";

const FUTURE = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

function session(visibility: string) {
  return {
    id: "session",
    name: null,
    visibility,
    status: "VOTING",
    date: FUTURE,
    communityId: "community",
  };
}

async function renderSession(visibility: string) {
  mocks.findSession.mockResolvedValue(session(visibility));
  return SessionDetailPage({
    params: Promise.resolve({ id: "session" }),
    searchParams: Promise.resolve({}),
  });
}

describe("S02 — lien direct d'une soirée pour un membre non invité", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SESSION_VISIBILITY_ENABLED", "true");
    mocks.getCurrentUser.mockResolvedValue({ id: "non-invite" });
    mocks.getSessionAccessRole.mockResolvedValue(null);
    mocks.getDiscoverableSessionPreview.mockResolvedValue({
      id: "session",
      date: FUTURE,
      status: "VOTING",
      visibility: "PUBLIC",
      attendanceCapacity: null,
      organizerName: "Organisateur",
      decidedGameName: null,
      confirmedCount: 0,
      waitlistCount: 0,
      applicationStatus: null,
      canJoin: true,
      canApply: false,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renvoie le même 404 qu'une soirée inexistante pour une soirée PRIVÉE", async () => {
    await expect(renderSession("PRIVATE")).rejects.toThrow("NOT_FOUND");

    expect(mocks.getSessionAccessRole).toHaveBeenCalledWith("non-invite", "session");
    expect(mocks.getDiscoverableSessionPreview).not.toHaveBeenCalled();
  });

  it("affiche une soirée PUBLIQUE à un membre non invité", async () => {
    await expect(renderSession("PUBLIC")).resolves.toBeTruthy();
    expect(mocks.getDiscoverableSessionPreview).toHaveBeenCalledWith("non-invite", "session");
  });

  it("affiche une soirée SUR CANDIDATURE à un membre non invité", async () => {
    await expect(renderSession("APPLICATION")).resolves.toBeTruthy();
    expect(mocks.getDiscoverableSessionPreview).toHaveBeenCalledWith("non-invite", "session");
  });
});
