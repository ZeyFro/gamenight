import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[session-audience.integration] TEST_DATABASE_URL absente — scénarios PostgreSQL ignorés.");

describe.skipIf(!TEST_DATABASE_URL)("destinataires de soirée : communauté, amitié et visibilité (Postgres)", () => {
  let db: import("@prisma/client").PrismaClient;
  let audience: typeof import("./session-audience");
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    audience = await import("./session-audience");
  });
  afterAll(async () => { vi.unstubAllEnvs(); await db.$disconnect(); });
  beforeEach(async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "true");
    vi.stubEnv("POTES_FRIENDS_ENABLED", "true");
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    await db.$executeRawUnsafe('TRUNCATE "Community", "User" CASCADE');
    const a = await db.community.create({ data: { slug: "aud-a-" + randomUUID(), name: "Serveur A", status: "ACTIVE", communityTeamsEnabled: true } });
    const b = await db.community.create({ data: { slug: "aud-b-" + randomUUID(), name: "Serveur B", status: "ACTIVE" } });
    ids.a = a.id;
    ids.b = b.id;
    for (const name of ["creator", "accepted", "pending", "hidden", "removed", "teammate", "outsider"]) {
      ids[name] = (await db.user.create({ data: { discordId: "aud-" + name + "-" + randomUUID(), discordName: name } })).id;
    }
    await db.membership.createMany({ data: [
      ...["creator", "accepted", "pending", "hidden", "removed", "teammate"].map((name) => ({ communityId: a.id, userId: ids[name], status: "ACTIVE" as const })),
      { communityId: b.id, userId: ids.outsider, status: "ACTIVE" },
    ] });
    await db.user.update({ where: { id: ids.creator }, data: { activeCommunityId: a.id } });
    const pair = (left: string, right: string) => left < right ? left + ":" + right : right + ":" + left;
    await db.friendship.createMany({ data: [
      { requesterId: ids.creator, addresseeId: ids.accepted, pairKey: pair(ids.creator, ids.accepted), status: "ACCEPTED" },
      { requesterId: ids.creator, addresseeId: ids.pending, pairKey: pair(ids.creator, ids.pending), status: "PENDING" },
      { requesterId: ids.creator, addresseeId: ids.hidden, pairKey: pair(ids.creator, ids.hidden), status: "ACCEPTED" },
      { requesterId: ids.creator, addresseeId: ids.removed, pairKey: pair(ids.creator, ids.removed), status: "ACCEPTED" },
    ] });
    await db.userProfileVisibility.create({ data: { userId: ids.hidden, visibility: "HIDDEN" } });
    const team = await db.communityTeam.create({ data: {
      communityId: a.id, createdById: ids.creator, name: "Équipe A", description: "", platform: "PC", maxMembers: 8,
    } });
    await db.communityTeamMember.createMany({ data: [
      { communityId: a.id, teamId: team.id, userId: ids.creator },
      { communityId: a.id, teamId: team.id, userId: ids.teammate },
    ] });
  });

  it("propose uniquement amis acceptés, équipiers et membres visibles du serveur actif", async () => {
    const candidates = await audience.listSessionAudienceCandidates(ids.creator);
    const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
    expect(byId.get(ids.accepted)?.isFriend).toBe(true);
    expect(byId.get(ids.pending)?.isFriend).toBe(false);
    expect(byId.get(ids.teammate)?.isTeammate).toBe(true);
    expect(byId.has(ids.hidden)).toBe(false);
    expect(byId.has(ids.outsider)).toBe(false);
  });

  it("revalide les ids choisis, refuse un profil masqué ou un autre serveur et conserve une sélection vide", async () => {
    await expect(audience.resolveSessionAudienceIds(ids.creator, [])).resolves.toEqual([]);
    await expect(audience.resolveSessionAudienceIds(ids.creator, [ids.accepted, ids.hidden, ids.outsider])).resolves.toEqual([ids.accepted]);
  });

  it("retire un ami du raccourci amical sans bloquer une sélection explicite du serveur", async () => {
    const pairKey = ids.creator < ids.removed ? ids.creator + ":" + ids.removed : ids.removed + ":" + ids.creator;
    await db.friendship.deleteMany({ where: { pairKey } });
    const candidate = (await audience.listSessionAudienceCandidates(ids.creator)).find(({ id }) => id === ids.removed);
    expect(candidate?.isFriend).toBe(false);
    await expect(audience.resolveSessionAudienceIds(ids.creator, [ids.removed])).resolves.toEqual([ids.removed]);
  });
});
