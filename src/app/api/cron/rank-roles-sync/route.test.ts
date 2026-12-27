import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ run: vi.fn(), after: vi.fn(), lock: vi.fn() }));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), after: mocks.after }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/discord-rank-roles", () => ({ runRankRoleCron: mocks.run }));
vi.mock("@/lib/discord-role-lock", () => ({ withRoleCreationLock: mocks.lock }));

import { GET } from "./route";

const call = (secret?: string) => GET(new Request("https://example.test/api/cron/rank-roles-sync", { headers: secret ? { authorization: `Bearer ${secret}` } : {} }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.lock.mockImplementation(async ({ run }: { run: () => Promise<unknown> }) => ({ status: "acquired", value: await run() }));
  mocks.run.mockResolvedValue({});
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/rank-roles-sync", () => {
  it("503 sans secret configuré, 401 avec un mauvais secret", async () => {
    expect((await call("x")).status).toBe(503);
    vi.stubEnv("CRON_SECRET", "secret");
    expect((await call("mauvais")).status).toBe(401);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it.each([["", "execute"], ["true", ""], ["true", "rollback"]])("allumé=%s mode=%s : aucun travail", async (enabled, mode) => {
    vi.stubEnv("CRON_SECRET", "secret");
    vi.stubEnv("DISCORD_RANK_ROLES_ENABLED", enabled);
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", mode);
    const response = await call("secret");
    expect([response.status, await response.json()]).toEqual([200, { enabled: false }]);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("mode réel : 202, un seul passage à la fois", async () => {
    vi.stubEnv("CRON_SECRET", "secret");
    vi.stubEnv("DISCORD_RANK_ROLES_ENABLED", "true");
    vi.stubEnv("DISCORD_RANK_ROLES_MODE", "execute");
    expect((await call("secret")).status).toBe(202);
    await (mocks.after.mock.calls[0][0] as () => Promise<void>)();
    expect(mocks.run).toHaveBeenCalledTimes(1);
    mocks.lock.mockResolvedValue({ status: "busy" });
    await call("secret");
    await (mocks.after.mock.calls[1][0] as () => Promise<void>)();
    expect(mocks.run).toHaveBeenCalledTimes(1);
  });
});
