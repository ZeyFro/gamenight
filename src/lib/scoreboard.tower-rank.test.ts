import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * C008 : le classement doit afficher le grade Tower (Irrégulier compris), pas
 * seulement le rang XP — le palmarès l'affichait déjà.
 */
const scopedDb = vi.hoisted(() => ({
  communityMemberStats: { findMany: vi.fn() },
  xpEvent: { groupBy: vi.fn() },
  towerChallengeProgress: { findMany: vi.fn() },
  towerChallengeAttemptParticipant: { groupBy: vi.fn() },
  towerChallengeAttempt: { groupBy: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    community: { findUnique: vi.fn().mockResolvedValue({ status: "ACTIVE" }) },
    user: {
      findMany: vi.fn().mockResolvedValue([
        { id: "irregular-user", discordName: "Melah", discordAvatar: null, color: "#fff" },
        { id: "regulars-user", discordName: "Koya", discordAvatar: null, color: "#fff" },
      ]),
    },
  },
}));
vi.mock("@/lib/default-community", () => ({ getDefaultCommunityId: vi.fn().mockResolvedValue("community-1") }));
vi.mock("@/lib/community-scoped-client", () => ({ scopedPrismaForCommunityId: vi.fn().mockResolvedValue(scopedDb) }));

import { getScoreboard } from "./scoreboard";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

function arrange() {
  scopedDb.communityMemberStats.findMany.mockResolvedValue([
    { userId: "irregular-user", xpTotal: 100, xpLifetime: 100 },
    { userId: "regulars-user", xpTotal: 50, xpLifetime: 50 },
  ]);
  scopedDb.xpEvent.groupBy.mockResolvedValue([]);
  scopedDb.towerChallengeProgress.findMany.mockResolvedValue([{ userId: "regulars-user", floorsClimbed: 31 }, { userId: "irregular-user", floorsClimbed: 100 }]);
  scopedDb.towerChallengeAttemptParticipant.groupBy.mockResolvedValue([]);
  scopedDb.towerChallengeAttempt.groupBy.mockResolvedValue([]);
}

describe("getScoreboard — grade Tower (C008)", () => {
  it("porte Irrégulier et Ranker, lus dans les étages", async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_IRREGULAR_GRANTS_ENABLED", "true");
    arrange();

    const entries = await getScoreboard("global", { communityId: "community-1" });

    expect(entries.find((e) => e.userId === "irregular-user")?.towerRank).toBe("Irrégulier");
    expect(entries.find((e) => e.userId === "regulars-user")?.towerRank).toBe("Ranker");
  });

  it("additionne les crédits solo et en équipe de la saison", async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    arrange();
    const userId = "regulars-user";
    scopedDb.towerChallengeProgress.findMany.mockResolvedValue([{ userId, floorsClimbed: 50 }]);
    scopedDb.towerChallengeAttempt.groupBy.mockResolvedValue([{ userId, _count: { _all: 3 } }]);
    scopedDb.towerChallengeAttemptParticipant.groupBy.mockResolvedValue([{ userId, _count: { _all: 2 } }]);
    const entries = await getScoreboard("global", { communityId: "community-1" });
    expect(entries.find(e => e.userId === userId)?.towerRank).toBe("High Ranker");
  });

  it("aucun grade Tower quand la Tour est éteinte (jamais un faux grade)", async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "false");
    arrange();

    const entries = await getScoreboard("global", { communityId: "community-1" });

    expect(entries.every((e) => e.towerRank === null)).toBe(true);
  });
});
