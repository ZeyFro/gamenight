import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[missions-model] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("missions : modèle de données (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let scoped: typeof import("@/lib/community-scoped-client");
  let communityId: string;
  let userId: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    scoped = await import("@/lib/community-scoped-client");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "MissionAssignment", "Membership", "Community", "User" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    userId = (await db.user.create({ data: { discordId: "mission-1", discordName: "Joueur" } })).id;
  }, 30_000);

  const row = (over: Record<string, unknown> = {}) => ({
    communityId, userId, scope: "DAILY" as const, periodKey: "2026-12-21", slot: 0, missionType: "BOOSTER_OPENED", target: 1, ...over,
  });

  it("valeurs par défaut : ACTIVE, progression 0, pas de date de complétion", async () => {
    const created = await db.missionAssignment.create({ data: row() });
    expect(created).toMatchObject({ progress: 0, status: "ACTIVE", completedAt: null });
  });

  it("la clé (communauté, membre, portée, période, emplacement) rend la génération idempotente", async () => {
    await db.missionAssignment.create({ data: row() });
    await expect(db.missionAssignment.create({ data: row({ missionType: "CARD_RECYCLED" }) })).rejects.toThrow();
    const res = await db.missionAssignment.createMany({ data: [row(), row({ slot: 1 }), row({ scope: "WEEKLY", periodKey: "2026-W52" })], skipDuplicates: true });
    expect(res.count).toBe(2);
    expect(await db.missionAssignment.count()).toBe(3);
  });

  it("supprimer le compte supprime ses missions", async () => {
    await db.missionAssignment.create({ data: row() });
    await db.user.delete({ where: { id: userId } });
    expect(await db.missionAssignment.count()).toBe(0);
  });

  it("modèle collectif : le client scopé exige communityId à la création", async () => {
    await db.membership.create({ data: { communityId, userId, status: "ACTIVE" } });
    const scopedDb = scoped.scopedPrismaForCommunity(communityId);
    const { communityId: _omit, ...withoutCommunity } = row();
    void _omit;
    await expect(scopedDb.missionAssignment.create({ data: withoutCommunity as never })).rejects.toThrow(/communityId/);
    const created = await scopedDb.missionAssignment.create({ data: row() });
    expect(created.communityId).toBe(communityId);
  });
});
