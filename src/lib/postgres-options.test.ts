import { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { postgresOptions } from "./postgres-options";

describe("Pilote PostgreSQL maison", () => {
  it("conserve Neon par défaut et refuse une configuration ambiguë", () => {
    expect(postgresOptions(undefined, undefined)).toBeNull();
    expect(postgresOptions("neon", undefined)).toBeNull();
    expect(() => postgresOptions("inconnu", undefined)).toThrow(/DRIVER/);
    expect(() => postgresOptions("pg", undefined)).toThrow(/DATABASE_URL/);
    expect(postgresOptions("pg", "postgresql://localhost/test")?.adapter.provider).toBe("postgres");
  });

  it.skipIf(!process.env.TEST_DATABASE_URL)("lit et annule une transaction sur PostgreSQL local via pg", async () => {
    const url = new URL(process.env.TEST_DATABASE_URL!);
    expect(["localhost", "127.0.0.1", "[::1]"]).toContain(url.hostname);
    const db = new PrismaClient(postgresOptions("pg", url.href)!);
    try {
      expect(await db.$queryRaw`SELECT 1::int AS ok`).toEqual([{ ok: 1 }]);
      await expect(db.$transaction(async tx => {
        await tx.$executeRaw`CREATE TEMP TABLE h04_probe (id int) ON COMMIT DROP`;
        throw new Error("annulation volontaire H04");
      })).rejects.toThrow("annulation volontaire H04");
    } finally {
      await db.$disconnect();
    }
  });
});
