import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

/** #1218 : le même créneau envoyé deux fois en même temps n'écrit qu'une ligne. PostgreSQL jetable. */
const url = process.env.TEST_DATABASE_URL;
const viewer = { id: "dispo-1218" };
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: url ? new Client({ datasourceUrl: url }) : {} };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => viewer }));
vi.mock("@/lib/community-stats", async (original) => ({ ...(await original()), writeCommunityIdForUser: async () => null }));

describe.skipIf(!url)("créneau hebdomadaire en double envoi", () => {
  let db: PrismaClient;
  const clean = () => db.user.deleteMany({ where: { id: viewer.id } });
  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    await clean();
    await db.user.create({ data: { id: viewer.id, discordId: "310000000000000001", discordName: "Dispo" } });
  });
  afterAll(async () => { await clean(); await db?.$disconnect(); });

  it("n'écrit qu'un créneau, et un créneau différent reste accepté", async () => {
    const { addWeeklySlot } = await import("./actions");
    const form = (startTime: string) => {
      const data = new FormData();
      for (const [key, value] of Object.entries({ dayOfWeek: "3", startTime, endTime: "00:00" })) data.set(key, value);
      return data;
    };
    expect(await Promise.all([addWeeklySlot(form("20:00")), addWeeklySlot(form("20:00"))])).toEqual([{ ok: true }, { ok: true }]);
    expect(await db.weeklyAvailability.count({ where: { userId: viewer.id } })).toBe(1);
    await addWeeklySlot(form("21:00"));
    expect(await db.weeklyAvailability.count({ where: { userId: viewer.id } })).toBe(2);
  });
});
