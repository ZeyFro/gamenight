import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cron tower-steam-autovalidate du 29/11 (« Transaction not found », 7,6 s) : chaque transaction interactive du module doit recevoir un
 * budget explicite (15 s, attente 10 s) et non les 5 s / 2 s par défaut de Prisma.
 */
const mocks = vi.hoisted(() => ({ transaction: vi.fn(), community: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.transaction, community: { findFirst: mocks.community } } }));
vi.mock("@/lib/community-scoped-client", () => ({
  scopedTransactionPrisma: () => ({ towerChallengeAttempt: { findMany: mocks.findMany, findFirst: mocks.findFirst } }),
}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/tower-challenges", () => ({ lockProgress: vi.fn(), rewardedTowerCompletions: vi.fn(), withTower: vi.fn() }));
vi.mock("@/lib/tower-challenge-announcements", () => ({ enqueueTowerChallengeEvent: vi.fn() }));
vi.mock("@/lib/tower-steam-announcements", () => ({
  enqueueTowerAutoValidationEvent: vi.fn(), towerAutoSlot: vi.fn(), towerSteamConfig: () => ({ guildId: "553922938101825536" }),
}));
vi.mock("@/lib/steam", () => ({ getGamePlaytimeMinutes: vi.fn(), getPlayerAchievements: vi.fn(), STEAM_ACTIVITY_CALL_TIMEOUT_MS: 5000 }));

import { captureTowerMeasureBaseline, runTowerSteamAutovalidation } from "./tower-steam-measure";

describe("budget des transactions du cron Steam", () => {
  beforeEach(() => {
    vi.stubEnv("STEAM_API_KEY", "test");
    mocks.transaction.mockReset().mockImplementation(async (work: (tx: unknown) => unknown) => work({}));
    mocks.community.mockReset().mockResolvedValue({ id: "tower-community" });
    mocks.findMany.mockReset().mockResolvedValue([]);
    mocks.findFirst.mockReset().mockResolvedValue(null);
  });

  it("le passage du cron ouvre toutes ses transactions avec 15 s de durée et 10 s d'attente, jamais les 5 s par défaut", async () => {
    await runTowerSteamAutovalidation(new Date(Date.now() + 55_000));
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
    for (const call of mocks.transaction.mock.calls) expect(call[1]).toEqual({ timeout: 15000, maxWait: 10000 });
  });

  it("le relevé du départ de mesure suit le même budget", async () => {
    expect(await captureTowerMeasureBaseline({ communityId: "tower-community", userId: "u1", attemptId: "a1" })).toBe("SKIPPED");
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.transaction.mock.calls[0][1]).toEqual({ timeout: 15000, maxWait: 10000 });
  });
});
