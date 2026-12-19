import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * C008 : le classement doit afficher le grade Tower (Irregular compris), pas
 * seulement le rang XP — le palmarès l'affichait déjà.
 */
const scopedDb = vi.hoisted(() => ({
  communityMemberStats: { findMany: vi.fn() },
  xpEvent: { groupBy: vi.fn() },
  towerChallengeProgress: { findMany: vi.fn() },
  towerIrregularGrant: { findMany: vi.fn() },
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
  scopedDb.towerChallengeProgress.findMany.mockResolvedValue([{ userId: "regulars-user", floorsClimbed: 31 }]);
  scopedDb.towerIrregularGrant.findMany.mockResolvedValue([{ userId: "irregular-user" }]);
  scopedDb.towerChallengeAttempt.groupBy.mockResolvedValue([]);
}

describe("getScoreboard — grade Tower (C008)", () => {
  it("porte Irregular et Ranker, lus dans les étages et l'attribution du staff", async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_IRREGULAR_GRANTS_ENABLED", "true");
    arrange();

    const entries = await getScoreboard("global", { communityId: "community-1" });

    expect(entries.find((e) => e.userId === "irregular-user")?.towerRank).toBe("Irregular");
    expect(entries.find((e) => e.userId === "regulars-user")?.towerRank).toBe("Ranker");
  });

  it("aucun grade Tower quand la Tour est éteinte (jamais un faux grade)", async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "false");
    arrange();

    const entries = await getScoreboard("global", { communityId: "community-1" });

    expect(entries.every((e) => e.towerRank === null)).toBe(true);
  });
});
