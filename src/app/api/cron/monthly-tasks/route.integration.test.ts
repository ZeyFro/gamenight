import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cron `monthly-tasks` : la purge quotidienne ne doit JAMAIS effacer le marqueur de révocation d'un administrateur
 * (`SensitiveOperationLog`, action `admin.revoke`, docs/REVOCATION_ADMIN.md), même très ancien. Témoin : un journal
 * d'erreurs de 400 jours, lui, est bien purgé (sinon le test passerait à vide). Postgres isolé (`TEST_DATABASE_URL`,
 * jamais Neon). Suite SKIPPÉE sans `TEST_DATABASE_URL`.
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  return { prisma: new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) };
});

// Tâches saisonnières hors sujet ici : neutralisées pour ne tester que les purges.
vi.mock("@/lib/seasons", () => ({ finalizeSeasonIfDue: vi.fn(async () => undefined) }));
vi.mock("@/lib/monthly-recap", () => ({ generateMonthlyRecapIfDue: vi.fn(async () => undefined) }));

if (!TEST_DATABASE_URL) {
  console.warn("[monthly-tasks.integration.test] TEST_DATABASE_URL absente — suite SKIPPÉE.");
}

const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!TEST_DATABASE_URL)("cron monthly-tasks — conservation du marqueur admin.revoke", () => {
  let db: import("@prisma/client").PrismaClient;
  let route: typeof import("./route");

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as import("@prisma/client").PrismaClient;
    route = await import("./route");
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  beforeEach(async () => {
    await db.$executeRawUnsafe(`TRUNCATE "SensitiveOperationLog", "ServerErrorLog" CASCADE`);
    vi.stubEnv("CRON_SECRET", "s3cret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("conserve une révocation d'administrateur de plus de 400 jours, et purge bien un journal d'erreurs ancien", async () => {
    const old = new Date(Date.now() - 400 * DAY);
    const revoke = await db.sensitiveOperationLog.create({ data: { action: "admin.revoke", outcome: "ok", target: "u-revoked", createdAt: old } });
    const oldError = await db.serverErrorLog.create({ data: { fingerprint: "fp-old", context: "cron", code: "E", message: "m", createdAt: old, lastAt: old } });

    const response = await route.GET(new Request("http://localhost/api/cron/monthly-tasks", { headers: { authorization: "Bearer s3cret" } }));
    expect(response.status).toBe(200);

    expect(await db.serverErrorLog.findUnique({ where: { id: oldError.id } })).toBeNull();
    expect(await db.sensitiveOperationLog.findUnique({ where: { id: revoke.id } })).not.toBeNull();
  });
});
