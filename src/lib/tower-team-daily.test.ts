import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  community: vi.fn(),
  teams: vi.fn(),
  daily: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { $transaction: mocks.transaction },
}));
vi.mock("@/lib/community-scoped-client", () => ({
  scopedTransactionPrisma: vi.fn(() => ({ communityTeam: { findMany: mocks.teams } })),
}));
vi.mock("@/lib/tower-challenges", () => ({
  getTeamDailyTowerChallenge: mocks.daily,
}));
vi.mock("@/lib/logger", () => ({
  logger: { error: mocks.error },
}));

import { assignDailyTowerTeamChallenges } from "./tower-team-daily";

// 18:30 Europe/Paris (CET) : heure à laquelle l'attribution est autorisée.
const DUE_INSTANT = new Date("2026-11-19T17:30:00.000Z");

describe("attribution quotidienne des défis équipe", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(DUE_INSTANT);
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", "553922938101825536");
    mocks.community.mockReset().mockResolvedValue({ id: "tower-community" });
    mocks.teams.mockReset().mockResolvedValue([
      { id: "team-a", communityId: "tower-community", members: [{ userId: "user-a" }] },
      { id: "team-b", communityId: "tower-community", members: [{ userId: "user-b" }] },
    ]);
    mocks.daily.mockReset().mockResolvedValue({ status: "TEAM_CHALLENGE" });
    mocks.error.mockReset();
    mocks.transaction.mockReset().mockImplementation(async (work) => work({ community: { findFirst: mocks.community }, $queryRaw: vi.fn().mockResolvedValue([]) }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("ne fait rien si les défis Tower sont désactivés", async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "false");
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toEqual({ checked: 0, failed: 0, complete: false });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it.each(["false", "", "TRUE", "1"])("interrupteur TOWER_TEAM_DAILY_ENABLED = %j : aucune attribution d'équipe, aucune lecture, à 18:30 Paris et quel que soit l'appelant", async (value) => {
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", value);
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toEqual({ checked: 0, failed: 0, complete: true });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.daily).not.toHaveBeenCalled();
  });

  it("interrupteur absent : aucune attribution (éteint par défaut)", async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", "553922938101825536");
    delete process.env.TOWER_TEAM_DAILY_ENABLED;
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toEqual({ checked: 0, failed: 0, complete: true });
    expect(mocks.daily).not.toHaveBeenCalled();
  });

  it("interrupteur allumé : comportement actuel (une attribution par équipe active à 18:30 Paris)", async () => {
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toMatchObject({ checked: 2, failed: 0, complete: true });
    expect(mocks.daily).toHaveBeenCalledTimes(2);
  });

  it("ne contacte pas la base si le serveur Discord est invalide", async () => {
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", "serveur-invalide");
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toEqual({ checked: 0, failed: 0, complete: false });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.daily).not.toHaveBeenCalled();
  });

  it("ne commence aucun travail quand le budget est déjà expiré", async () => {
    expect(await assignDailyTowerTeamChallenges(new Date(0))).toEqual({ checked: 0, failed: 0, complete: false });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.daily).not.toHaveBeenCalled();
  });

  it("n'attribue rien avant 18:00 Europe/Paris, même avec un budget valide", async () => {
    vi.setSystemTime(new Date("2026-11-19T16:59:59.000Z")); // 17:59:59 à Paris
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toEqual({ checked: 0, failed: 0, complete: true });
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.daily).not.toHaveBeenCalled();
  });

  it("respecte l'heure d'été : rien à 17:59 Paris et attribution à 18:00 Paris (CEST)", async () => {
    vi.setSystemTime(new Date("2026-07-14T15:59:59.000Z")); // 17:59:59 à Paris
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toEqual({ checked: 0, failed: 0, complete: true });
    expect(mocks.daily).not.toHaveBeenCalled();
    vi.setSystemTime(new Date("2026-07-14T16:00:00.000Z")); // 18:00 à Paris
    mocks.daily.mockClear();
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toEqual({ checked: 2, failed: 0, complete: true });
    expect(mocks.daily).toHaveBeenCalledTimes(2);
  });

  it("n'attribue rien sans communauté active éligible", async () => {
    mocks.community.mockResolvedValue(null);
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toEqual({ checked: 0, failed: 0, complete: true });
    expect(mocks.teams).not.toHaveBeenCalled();
    expect(mocks.daily).not.toHaveBeenCalled();
  });

  it("arrête les attributions suivantes quand le budget expire pendant une équipe", async () => {
    const base = DUE_INSTANT.getTime();
    const clock = vi.spyOn(Date, "now").mockReturnValue(base);
    try {
      mocks.daily.mockImplementationOnce(async () => {
        clock.mockReturnValue(base + 6_000);
        return { status: "TEAM_CHALLENGE" };
      });
      expect(await assignDailyTowerTeamChallenges(new Date(base + 6_005))).toEqual({ checked: 1, failed: 0, complete: false });
      expect(mocks.daily).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
    }
  });

  it("vérifie chaque équipe active avec un acteur membre", async () => {
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toEqual({ checked: 2, failed: 0, complete: true });
    expect(mocks.daily).toHaveBeenNthCalledWith(1, {
      communityId: "tower-community", userId: "user-a", teamId: "team-a",
    }, expect.any(Date));
    expect(mocks.daily).toHaveBeenNthCalledWith(2, {
      communityId: "tower-community", userId: "user-b", teamId: "team-b",
    }, expect.any(Date));
  });

  it("isole l'échec d'une équipe et poursuit les autres", async () => {
    mocks.daily.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce({ status: "TEAM_CHALLENGE" });
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5_000))).toEqual({ checked: 1, failed: 1, complete: false });
    expect(mocks.error).toHaveBeenCalledOnce();
  });

  it("signale la page suivante au-delà de cent équipes", async () => {
    mocks.teams.mockResolvedValueOnce(Array.from({ length: 101 }, (_, index) => ({
      id: `team-${index}`, communityId: "tower-community", members: [{ userId: `user-${index}` }],
    })));
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5000))).toEqual({ checked: 100, failed: 0, complete: false });
    expect(mocks.daily).toHaveBeenCalledTimes(100);
  });

  it("une famille sans défi possible n'est pas une panne, et n'est pas comptée comme attribuée", async () => {
    mocks.daily.mockResolvedValueOnce({ status: "NO_CHALLENGE" }).mockResolvedValueOnce({ status: "TEAM_CHALLENGE" });
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5000))).toEqual({ checked: 1, failed: 0, complete: true, noChallenge: 1 });
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("un autre refus reste un échec, journalisé avec sa raison", async () => {
    mocks.daily.mockResolvedValue({ status: "UNAVAILABLE" });
    expect(await assignDailyTowerTeamChallenges(new Date(Date.now() + 5000))).toEqual({ checked: 0, failed: 2, complete: false });
    expect(mocks.error).toHaveBeenCalledWith("tower:team-daily", "Attribution refusée : UNAVAILABLE", expect.anything());
  });
});
