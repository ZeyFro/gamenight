import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { AccountBlobOps } from "@/lib/account-deletion";

/**
 * Config PC facultative (retour utilisateur 16/12, point 8) : export et suppression de compte. PostgreSQL
 * isolé (`TEST_DATABASE_URL`, jamais Neon), aucun réseau (Blob injecté). Suite SKIPPÉE sans `TEST_DATABASE_URL` :
 * l'exigence n'est alors PAS validée par cette exécution.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@vercel/blob", () => ({ del: vi.fn(), list: vi.fn(), head: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  return { prisma: new Client({ datasourceUrl: TEST_DATABASE_URL }) };
});
if (!TEST_DATABASE_URL) console.warn("[account-pc-config] TEST_DATABASE_URL absente : suite SKIPPÉE, config PC NON validée sur SQL réel.");

const TABLES = 'TRUNCATE "User", "Community", "AccountDeletionLog" CASCADE';

describe.skipIf(!TEST_DATABASE_URL)("config PC — export et suppression de compte", () => {
  let db: PrismaClient;
  let deletion: typeof import("@/lib/account-deletion");
  let exporter: typeof import("@/lib/account-export");
  const ids: Record<string, string> = {};
  const blobOps: AccountBlobOps = {
    listPublicUrls: vi.fn().mockResolvedValue([]), deletePublic: vi.fn().mockResolvedValue(undefined), deletePrivate: vi.fn().mockResolvedValue(undefined),
  };

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    deletion = await import("@/lib/account-deletion");
    exporter = await import("@/lib/account-export");
  });
  afterAll(async () => { await db?.$executeRawUnsafe(TABLES); await db?.$disconnect(); });

  beforeEach(async () => {
    await db.$executeRawUnsafe(TABLES);
    ids.alice = (await db.user.create({ data: { discordId: "pc-alice", discordName: "PcAlice" } })).id;
    ids.bob = (await db.user.create({ data: { discordId: "pc-bob", discordName: "PcBob" } })).id;
    await db.userPcConfig.create({ data: { userId: ids.alice, cpu: "Intel i7-13700K", gpu: "RTX 4070", ram: "32 Go DDR5", peripherals: "Écran 27'' 165 Hz" } });
    await db.userPcConfig.create({ data: { userId: ids.bob, gpu: "RTX 3060" } });
  });

  it("l'export d'Alice contient sa config PC complète, sans celle de Bob", async () => {
    const data = await exporter.buildAccountExport(ids.alice);
    const donnees = data!.donnees;
    expect(donnees.UserPcConfig).toEqual([expect.objectContaining({ userId: ids.alice, cpu: "Intel i7-13700K", gpu: "RTX 4070", ram: "32 Go DDR5", peripherals: "Écran 27'' 165 Hz" })]);
  });

  it("la suppression du compte efface la config PC d'Alice, celle de Bob reste intacte", async () => {
    const result = await deletion.deleteAccount(ids.alice, { blobOps });
    expect(result.status).toBe("deleted");
    expect(await db.userPcConfig.count({ where: { userId: ids.alice } })).toBe(0);
    expect(await db.userPcConfig.findUnique({ where: { userId: ids.bob } })).toMatchObject({ gpu: "RTX 3060" });
  });
});
