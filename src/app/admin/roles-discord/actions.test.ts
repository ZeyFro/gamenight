import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireAdmin: vi.fn(), rate: vi.fn(), sync: vi.fn(), rollback: vi.fn(), record: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/admin", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("@/lib/shared-rate-limit", () => ({ checkSharedRateLimit: mocks.rate }));
vi.mock("@/lib/discord-rank-roles", () => ({ queueRankRoleSync: mocks.sync, queueRankRoleRollback: mocks.rollback }));
vi.mock("@/lib/sensitive-operation-log", () => ({ recordSensitiveOperation: mocks.record }));

import { rollbackRankRolesAction, syncRankRolesAction } from "./actions";

const run = (action: (data: FormData) => Promise<void>, values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return action(data).then(() => "aucune redirection", (error: Error) => error.message);
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DISCORD_RANK_ROLES_ENABLED", "true");
  mocks.requireAdmin.mockResolvedValue({ id: "admin1" });
  mocks.rate.mockResolvedValue(true);
  mocks.sync.mockResolvedValue({ status: "queued", count: 3, remaining: 0 });
  mocks.rollback.mockResolvedValue({ status: "nothing" });
});
afterEach(() => vi.unstubAllEnvs());

describe("actions des rôles de rang et de grade", () => {
  it("non-admin ou interrupteur éteint : rien", async () => {
    mocks.requireAdmin.mockResolvedValueOnce(null);
    expect(await run(syncRankRolesAction, { communityId: "c1" })).toBe("REDIRECT:/");
    vi.stubEnv("DISCORD_RANK_ROLES_ENABLED", "false");
    expect(await run(rollbackRankRolesAction, { communityId: "c1" })).toBe("REDIRECT:/");
    expect(mocks.sync).not.toHaveBeenCalled();
    expect(mocks.rollback).not.toHaveBeenCalled();
  });

  it("applique le lot et journalise ; un rang ou un rôle glissé dans le formulaire est ignoré", async () => {
    expect(await run(syncRankRolesAction, { communityId: "c1", after: "u1", next: "u26", rang: "Gardien", role: "1" })).toBe("REDIRECT:/admin/roles-discord?c=c1&r=queued&n=3&suite=u26");
    expect(mocks.sync).toHaveBeenCalledWith({ communityId: "c1", lot: { after: "u1" } });
    expect(mocks.record).toHaveBeenCalledWith({ actorId: "admin1", action: "discord.rank_roles_sync", communityId: "c1", outcome: "queued:3" });
  });

  it("valeurs invalides ou trop de demandes : refus journalisé", async () => {
    expect(await run(syncRankRolesAction, { communityId: "c1/../x" })).toContain("r=invalid");
    mocks.rate.mockResolvedValue(false);
    expect(await run(rollbackRankRolesAction, { communityId: "c1" })).toContain("r=rate");
    expect(mocks.sync).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenCalledTimes(2);
  });

  it("retour arrière journalisé", async () => {
    expect(await run(rollbackRankRolesAction, { communityId: "c1", after: "u1" })).toContain("r=nothing");
    expect(mocks.rollback).toHaveBeenCalledWith("c1", "u1");
    expect(mocks.record).toHaveBeenCalledWith({ actorId: "admin1", action: "discord.rank_roles_rollback", communityId: "c1", outcome: "nothing" });
  });
});
