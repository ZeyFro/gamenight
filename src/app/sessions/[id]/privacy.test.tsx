import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  findSession: vi.fn(),
  getSessionAccessRole: vi.fn(),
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

describe("S02 — page de soirée privée", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentUser.mockResolvedValue({ id: "non-invite" });
    mocks.findSession.mockResolvedValue({ id: "private-session", status: "PLANNING", communityId: "community" });
    mocks.getSessionAccessRole.mockResolvedValue(null);
  });

  it("renvoie le même 404 qu'une soirée inexistante à un non-invité", async () => {
    await expect(SessionDetailPage({
      params: Promise.resolve({ id: "private-session" }),
      searchParams: Promise.resolve({}),
    })).rejects.toThrow("NOT_FOUND");

    expect(mocks.getSessionAccessRole).toHaveBeenCalledWith("non-invite", "private-session");
  });
});
