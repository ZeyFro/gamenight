import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  canAccess: vi.fn(),
  lockCommunityProgress: vi.fn(),
  statsCommunityId: vi.fn(),
  scopedTransactionPrisma: vi.fn(),
  buildBracket: vi.fn(),
  isRegisteredTeamTournament: vi.fn(),
  enqueueThreadMember: vi.fn(),
  enqueueAnnounceUpdate: vi.fn(),
  tx: {
    $queryRaw: vi.fn(),
    tournamentParticipant: { deleteMany: vi.fn() },
  },
  scoped: {
    tournamentParticipant: { findMany: vi.fn(), create: vi.fn() },
    communityMemberStats: { createMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { $transaction: async (cb: (tx: unknown) => unknown) => cb(mocks.tx) },
}));
vi.mock("@/lib/community-access", () => ({ canAccessTournament: mocks.canAccess }));
vi.mock("@/lib/member-stats", () => ({ lockCommunityProgress: mocks.lockCommunityProgress }));
vi.mock("@/lib/community-stats", () => ({ statsCommunityIdForSession: mocks.statsCommunityId }));
vi.mock("@/lib/community-scoped-client", () => ({ scopedTransactionPrisma: mocks.scopedTransactionPrisma }));
vi.mock("@/lib/tournaments", () => ({ buildBracketInTransaction: mocks.buildBracket }));
vi.mock("@/lib/tournament-team-guards", () => ({ isRegisteredTeamTournament: mocks.isRegisteredTeamTournament }));
vi.mock("@/lib/tournament-announce", () => ({
  enqueueTournamentThreadMember: mocks.enqueueThreadMember,
  enqueueTournamentAnnounceUpdate: mocks.enqueueAnnounceUpdate,
}));
vi.mock("@/lib/xp-actions", () => ({ isUniqueConstraintViolation: () => false }));

import { registerTournamentParticipant } from "./tournament-registration";
import { unregisterTournamentParticipant } from "./tournament-unregistration";

const tournamentRow = (announceViaBot: boolean) => ({
  id: "t1",
  status: "REGISTRATION",
  maxPlayers: 4,
  announceViaBot,
  communityId: "c",
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.canAccess.mockResolvedValue(true);
  mocks.lockCommunityProgress.mockResolvedValue(true);
  mocks.statsCommunityId.mockResolvedValue("c");
  mocks.scopedTransactionPrisma.mockReturnValue(mocks.scoped);
  mocks.buildBracket.mockResolvedValue(undefined);
  mocks.isRegisteredTeamTournament.mockResolvedValue(false);
  mocks.scoped.tournamentParticipant.findMany.mockResolvedValue([]);
  mocks.scoped.tournamentParticipant.create.mockResolvedValue({});
  mocks.scoped.communityMemberStats.createMany.mockResolvedValue({});
  mocks.scoped.communityMemberStats.update.mockResolvedValue({});
  mocks.scoped.communityMemberStats.updateMany.mockResolvedValue({});
  mocks.tx.tournamentParticipant.deleteMany.mockResolvedValue({ count: 1 });
});

describe("C043 : annonce éditée à l'inscription et à la désinscription", () => {
  it("une inscription enfile l'édition de l'annonce quand l'annonce est active", async () => {
    mocks.tx.$queryRaw.mockResolvedValue([tournamentRow(true)]);
    expect(await registerTournamentParticipant("u1", "t1")).toBe("registered");
    expect(mocks.enqueueThreadMember).toHaveBeenCalledWith("t1", "u1", mocks.tx);
    expect(mocks.enqueueAnnounceUpdate).toHaveBeenCalledWith("t1", mocks.tx);
  });

  it("sans annonce active, rien n'est enfilé", async () => {
    mocks.tx.$queryRaw.mockResolvedValue([tournamentRow(false)]);
    expect(await registerTournamentParticipant("u1", "t1")).toBe("registered");
    expect(mocks.enqueueThreadMember).not.toHaveBeenCalled();
    expect(mocks.enqueueAnnounceUpdate).not.toHaveBeenCalled();
  });

  it("une désinscription réelle enfile l'édition de l'annonce", async () => {
    mocks.tx.$queryRaw.mockResolvedValue([tournamentRow(true)]);
    expect(await unregisterTournamentParticipant("u1", "t1")).toBe(true);
    expect(mocks.enqueueAnnounceUpdate).toHaveBeenCalledWith("t1", mocks.tx);
  });

  it("une désinscription sans effet n'enfile rien", async () => {
    mocks.tx.$queryRaw.mockResolvedValue([tournamentRow(true)]);
    mocks.tx.tournamentParticipant.deleteMany.mockResolvedValue({ count: 0 });
    expect(await unregisterTournamentParticipant("u1", "t1")).toBe(true);
    expect(mocks.enqueueAnnounceUpdate).not.toHaveBeenCalled();
  });
});
