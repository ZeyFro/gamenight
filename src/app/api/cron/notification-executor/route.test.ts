import { beforeEach, describe, expect, it, vi } from "vitest";

// La route doit se charger sans client Prisma (contrôle `rules`, #1070) : tout import statique de Prisma fait échouer ce fichier.
vi.mock("@prisma/client", () => {
  throw new Error("la route ne doit pas charger Prisma à l'import");
});
const runExecutorBatch = vi.fn();
const settleDueTowerChallenges = vi.fn();
vi.mock("@/lib/tower-challenges", () => ({ settleDueTowerChallenges: (...a: unknown[]) => settleDueTowerChallenges(...a) }));
const settleSeasonPasses = vi.fn();
vi.mock("@/lib/season-pass/settlement", () => ({ settleSeasonPasses: (...a: unknown[]) => settleSeasonPasses(...a) }));
vi.mock("@/lib/notification-executor", () => ({ runExecutorBatch: (...a: unknown[]) => runExecutorBatch(...a) }));
vi.mock("@/lib/notification-dispatch", () => ({ DISPATCH_RESOLVER: {} }));
const logger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger }));
const afterTasks: Array<() => Promise<void>> = [];
vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, after: (cb: () => Promise<void>) => void afterTasks.push(cb) };
});

import { GET } from "./route";

const req = (authorization?: string) =>
  new Request("https://example.test/api/cron/notification-executor", { headers: authorization ? { authorization } : {} });

describe("/api/cron/notification-executor", () => {
  beforeEach(() => {
    afterTasks.length = 0;
    vi.clearAllMocks();
    runExecutorBatch.mockResolvedValue({ processed: 2, sent: 2, failed: 0 });
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "false");
    vi.stubEnv("SEASON_PASS_ENABLED", "");
    settleSeasonPasses.mockResolvedValue({ granted: 0, failed: 0, complete: true });
    settleDueTowerChallenges.mockResolvedValue({ processed: 1, approved: 1, rejected: 0 });
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "true");
  });

  it("202 immédiat, le lot ne tourne que dans after()", async () => {
    const res = await GET(req("Bearer s3cret"));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ enabled: true, status: "accepted" });
    expect(runExecutorBatch).not.toHaveBeenCalled();
    await afterTasks[0]();
    expect(runExecutorBatch).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith("cron:notification-executor", "Batch fin.", expect.objectContaining({ sent: 2 }));
  });

  it("erreur du lot journalisée (logger.error), jamais avalée", async () => {
    runExecutorBatch.mockRejectedValue(new Error("boom"));
    await GET(req("Bearer s3cret"));
    await afterTasks[0]();
    expect(logger.error).toHaveBeenCalledWith("cron:notification-executor", expect.any(Error), expect.any(Object));
  });

  it("pass de saison : jamais appelé éteint ; allumé, son échec est journalisé et n'empêche pas les livraisons", async () => {
    await GET(req("Bearer s3cret"));
    await afterTasks[0]();
    expect(settleSeasonPasses).not.toHaveBeenCalled();
    vi.stubEnv("SEASON_PASS_ENABLED", "true");
    settleSeasonPasses.mockRejectedValue(new Error("boom"));
    await GET(req("Bearer s3cret"));
    await afterTasks[1]();
    expect(settleSeasonPasses).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith("cron:season-pass", expect.any(Error), expect.any(Object));
    expect(runExecutorBatch).toHaveBeenCalledTimes(2);
    expect(runExecutorBatch).toHaveBeenLastCalledWith(expect.objectContaining({ batchBudgetMs: expect.any(Number) }));
  });

  it("éteint : {enabled:false} synchrone, rien dans after()", async () => {
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "");
    const res = await GET(req("Bearer s3cret"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ enabled: false, processed: 0 });
    expect(afterTasks).toHaveLength(0);
  });

  it("401 mauvais jeton, 503 sans CRON_SECRET, rien lancé", async () => {
    expect((await GET(req("Bearer nope"))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(req("Bearer s3cret"))).status).toBe(503);
    expect(afterTasks).toHaveLength(0);
  });
  it("réutilise le cron existant pour clôturer les défis avant livraison, seulement si activé", async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    await GET(req("Bearer s3cret"));
    await afterTasks[0]();
    expect(settleDueTowerChallenges).toHaveBeenCalledWith(expect.any(Date));
  });

  it("blocks the executor on Preview even when enabled", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    const response = await GET(req("Bearer s3cret"));
    expect(response.status).toBe(503);
    expect(runExecutorBatch).not.toHaveBeenCalled();
    expect(afterTasks).toHaveLength(0);
  });

});
