import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * C043(b) — constat du tournoi cmx2atot (29/11) : `thread-invite`, `member:*`
 * et `thread-delete` finissaient en FAILED sans jamais appeler Discord, parce
 * qu'ils retentaient huit fois une dépendance (`thread` SEND) déjà terminale.
 * Une dépendance terminale doit désormais être un refus définitif (SKIPPED),
 * jamais une épuisement de budget de tentatives.
 */
const {
  tournamentFindUnique,
  userFindUnique,
  deliveryFindFirst,
  deliveryUpdateMany,
  activeCommunity,
  sourceMatches,
  memberCheck,
} = vi.hoisted(() => ({
  tournamentFindUnique: vi.fn(),
  userFindUnique: vi.fn(),
  deliveryFindFirst: vi.fn(),
  deliveryUpdateMany: vi.fn(),
  activeCommunity: vi.fn(),
  sourceMatches: vi.fn(),
  memberCheck: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    tournament: { findUnique: tournamentFindUnique },
    user: { findUnique: userFindUnique },
    notificationDelivery: { findFirst: deliveryFindFirst, updateMany: deliveryUpdateMany },
  },
}));
vi.mock("@/lib/community-channels", () => ({
  resolveTournamentAnnounceConfig: vi.fn().mockResolvedValue({ guildId: "guild-1", channelId: "channel-1" }),
}));
vi.mock("@/lib/community-isolation", () => ({
  isMemberOfCommunity: memberCheck,
  isCommunityIsolationEnabled: () => true,
  communityMemberUserWhere: () => ({}),
}));
vi.mock("@/lib/notification-delivery", () => ({
  notificationEventMatchesSource: sourceMatches,
  isNotificationEventCommunityActive: activeCommunity,
  createNotificationEvent: vi.fn(),
  enqueueDelivery: vi.fn(),
  hasUnsettledDeliveriesWithPrefix: vi.fn(),
}));
vi.mock("@/lib/notification-channel-preferences", () => ({
  filterUsersByNotificationChannelPreference: vi.fn(),
}));
vi.mock("@/lib/discord-bot-config", () => ({ isTournamentDirectMessageEnabled: () => false }));
vi.mock("@/lib/discord-dm", () => ({
  enqueueDirectMessageEdits: vi.fn(),
  enqueueDirectMessageFallback: vi.fn(),
  enqueueDirectMessages: vi.fn(),
  parseDmRole: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

import { skipPendingTournamentCreationDeliveries, tournamentAnnounceResolver } from "./tournament-announce";

const event = { sourceId: "tournament-1", communityId: "community-1", category: "TOURNAMENT" } as never;

function delivery(role: string) {
  return { targetSlot: `default-guild:TOURNAMENT:tournament-1:${role}`, operation: "SEND", channel: "DISCORD_CHANNEL" } as never;
}

function tournament(status = "REGISTRATION") {
  return {
    id: "tournament-1",
    communityId: "community-1",
    createdById: "creator-1",
    notifiedUserIds: [],
    name: "Tournoi",
    status,
    visibility: "PUBLIC",
    announceViaBot: true,
    discordGuildId: "guild-1",
    discordChannelId: "channel-1",
    matches: [],
  };
}

describe("dépendance de fil terminale", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    activeCommunity.mockResolvedValue(true);
    sourceMatches.mockResolvedValue(true);
    memberCheck.mockResolvedValue(true);
    tournamentFindUnique.mockResolvedValue(tournament());
    userFindUnique.mockResolvedValue({ id: "user-1", discordId: "discord-1" });
    deliveryUpdateMany.mockResolvedValue({ count: 3 });
  });

  it("thread-invite est refusé définitivement quand le SEND du fil a échoué", async () => {
    deliveryFindFirst.mockImplementation(async ({ where }: { where?: { status?: string } }) =>
      where?.status === "SENT" ? null : { status: "FAILED" }
    );
    const result = await tournamentAnnounceResolver.resolve({ delivery: delivery("thread-invite"), event, now: new Date() });
    expect(result).toEqual({ eligible: false, reason: "expired" });
  });

  it("member est refusé définitivement quand le SEND du fil a échoué", async () => {
    deliveryFindFirst.mockImplementation(async ({ where }: { where?: { status?: string } }) =>
      where?.status === "SENT" ? null : { status: "FAILED" }
    );
    const result = await tournamentAnnounceResolver.resolve({ delivery: delivery("member:user-1"), event, now: new Date() });
    expect(result).toEqual({ eligible: false, reason: "expired" });
  });

  it("match-result attend encore quand le fil est seulement en attente", async () => {
    tournamentFindUnique.mockResolvedValue(tournament("IN_PROGRESS"));
    deliveryFindFirst.mockImplementation(async ({ where }: { where?: { status?: string } }) =>
      where?.status === "SENT" ? null : { status: "PENDING" }
    );
    const result = await tournamentAnnounceResolver.resolve({ delivery: delivery("match-result:match-1"), event, now: new Date() });
    expect(result).toEqual({ eligible: false, reason: "dependency_not_ready" });
  });
});

describe("skipPendingTournamentCreationDeliveries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    deliveryUpdateMany.mockResolvedValue({ count: 4 });
  });

  it("abandonne les SEND de création encore PENDING du seul tournoi supprimé", async () => {
    const count = await skipPendingTournamentCreationDeliveries("tournament-1");
    expect(count).toBe(4);
    const call = deliveryUpdateMany.mock.calls[0][0];
    expect(call.where.operation).toBe("SEND");
    expect(call.where.status).toBe("PENDING");
    expect(call.where.OR[0].targetSlot.in).toContain("default-guild:TOURNAMENT:tournament-1:thread");
    expect(call.where.OR[1].targetSlot.startsWith).toBe("default-guild:TOURNAMENT:tournament-1:member:");
    expect(call.data.status).toBe("SKIPPED");
    expect(call.data.errorClass).toBe("tournament:deleted_before_send");
  });
});
