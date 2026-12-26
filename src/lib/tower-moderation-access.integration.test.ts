import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { PrismaClient } from "@prisma/client";

/** #1216 : propriétaire du serveur et arbitre passent le proxy /admin des pages de la Tour. PostgreSQL jetable. */
const url = process.env.TEST_DATABASE_URL;
const viewer = vi.hoisted(() => ({ discordId: "" }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: url ? new Client({ datasourceUrl: url }) : {} };
});
vi.mock("@/auth", () => ({ auth: async () => ({ user: { discordId: viewer.discordId, sessionCreatedAt: Date.now() } }) }));

describe.skipIf(!url)("accès aux pages de modération de la Tour (#1216)", () => {
  let db: PrismaClient;
  const owner = { id: "tma-owner", discordId: "300000000000000001" };
  const arbiter = { id: "tma-arbiter", discordId: "300000000000000002" };
  const member = { id: "tma-member", discordId: "300000000000000003" };
  const status = async (who: { discordId: string }, path: string) => {
    viewer.discordId = who.discordId;
    const { proxy } = await import("@/proxy");
    return (await proxy(new NextRequest(`https://gamenight.example${path}`))).status;
  };

  // La base d’intégration est partagée par toute la suite : rien ne doit rester derrière ce fichier.
  const empty = () => db.$executeRawUnsafe(`TRUNCATE "TowerChallengeAttempt", "TowerChallengeDefinition", "Membership", "User", "Community" CASCADE`);
  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    await empty();
    await db.community.create({ data: { id: "tma", slug: "tma", name: "Tour", status: "ACTIVE", towerChallengesEnabled: true } });
    for (const [who, role] of [[owner, "OWNER"], [arbiter, "MEMBER"], [member, "MEMBER"]] as const) {
      await db.user.create({ data: { ...who, discordName: who.id } });
      await db.membership.create({ data: { communityId: "tma", userId: who.id, status: "ACTIVE", role, joinedAt: new Date() } });
    }
    await db.towerChallengeDefinition.create({ data: { id: "tma-def", communityId: "tma", title: "Défi", instructions: "Faire.", rewardFloors: 1 } });
    await db.towerChallengeAttempt.create({ data: {
      id: "tma-try", communityId: "tma", userId: owner.id, definitionId: "tma-def", requestKey: "tma-try", title: "Défi",
      instructions: "Faire.", rewardFloors: 1, assignedAt: new Date(Date.now() - 48 * 3_600_000), expiresAt: new Date(), status: "REJECTED",
    } });
    await db.towerChallengeAppeal.create({ data: {
      communityId: "tma", attemptId: "tma-try", authorUserId: owner.id, reason: "Revoir", dueAt: new Date(),
      arbiterUserId: arbiter.id, status: "UPHELD",
    } });
  });
  afterAll(async () => { await empty(); await db?.$disconnect(); });

  it("propriétaire : les deux pages ; arbitre : les contestations seulement ; membre : aucune", async () => {
    expect(await status(owner, "/admin/tower-appeals")).toBe(200);
    expect(await status(owner, "/admin/tower-propositions")).toBe(200);
    expect(await status(owner, "/admin")).toBe(404);
    expect(await status(owner, "/admin/journal")).toBe(404);
    expect(await status(arbiter, "/admin/tower-appeals")).toBe(200);
    expect(await status(arbiter, "/admin/tower-propositions")).toBe(404);
    expect(await status(member, "/admin/tower-appeals")).toBe(404);
    expect(await status(member, "/admin/tower-propositions")).toBe(404);
  });

  it("l'arbitre garde la page après sa décision ; un membre reste refusé", async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    const { getTowerChallengeStaffQueue } = await import("./tower-challenges");
    expect(await getTowerChallengeStaffQueue({ communityId: "tma", userId: arbiter.id })).toMatchObject({ status: "STAFF_QUEUE", isStaff: false, appeals: [] });
    expect(await getTowerChallengeStaffQueue({ communityId: "tma", userId: member.id })).toEqual({ status: "FORBIDDEN" });
    vi.unstubAllEnvs();
  });
});
