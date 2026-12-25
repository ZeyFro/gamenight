import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { acquireCronLock, releaseCronLock } from "./cron-lock";
import { prisma } from "./prisma";

const name = "test-renouvellement";
const LEASE = 300;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!process.env.TEST_DATABASE_URL)("renouvellement du bail hors Vercel", () => {
  beforeEach(async () => {
    vi.stubEnv("VERCEL", undefined);
    vi.stubEnv("VERCEL_ENV", undefined);
    await prisma.cronLock.upsert({ where: { name }, create: { name }, update: { lockedAt: null, token: null } });
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await prisma.cronLock.deleteMany({ where: { name } });
  });

  it("une exécution plus longue que le bail garde le verrou, puis le libère", async () => {
    const first = await acquireCronLock(name, LEASE);
    if (!first.acquired) throw new Error("verrou attendu");
    await wait(LEASE * 3);
    expect(await acquireCronLock(name, LEASE)).toEqual({ acquired: false, reason: "locked" });
    await releaseCronLock(first.token, name);
    const second = await acquireCronLock(name, LEASE);
    expect(second.acquired).toBe(true);
    if (second.acquired) await releaseCronLock(second.token, name);
  });

  it("sur Vercel, rien ne change : le bail expire", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect((await acquireCronLock(name, LEASE)).acquired).toBe(true);
    await wait(LEASE * 2);
    expect((await acquireCronLock(name, LEASE)).acquired).toBe(true);
  });

  it("un verrou repris par une autre exécution n'est ni prolongé ni libéré par l'ancienne", async () => {
    const first = await acquireCronLock(name, LEASE);
    if (!first.acquired) throw new Error("verrou attendu");
    const at = new Date("2030-01-01T00:00:00Z");
    await prisma.cronLock.update({ where: { name }, data: { token: "autre", lockedAt: at } });
    await wait(LEASE);
    await releaseCronLock(first.token, name);
    expect(await prisma.cronLock.findUnique({ where: { name } })).toMatchObject({ token: "autre", lockedAt: at });
  });
});
