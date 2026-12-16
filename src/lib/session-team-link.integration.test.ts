import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[session-team-link] TEST_DATABASE_URL absente : tests PostgreSQL ignorés.");

describe.skipIf(!TEST_DATABASE_URL)("liaison facultative soirée-équipe : PostgreSQL isolé", () => {
  let db: import("@prisma/client").PrismaClient;
  let createVotingSessionInTransaction: typeof import("./session-creation").createVotingSessionInTransaction;
  let teams: typeof import("./community-teams");
  let sessionAccess: typeof import("./session-access");
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    ({ createVotingSessionInTransaction } = await import("./session-creation"));
    teams = await import("./community-teams");
    sessionAccess = await import("./session-access");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe(`TRUNCATE "SessionInvite", "Session", "CommunityTeamMember", "CommunityTeam", "Membership", "User", "Game", "Community" CASCADE`);
    ids.community = (await db.community.create({ data: { slug: "tower-session-link", name: "Tower", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    ids.other = (await db.community.create({ data: { slug: "other-session-link", name: "Other", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    for (const name of ["leader", "nonmember", "outsider"]) ids[name] = (await db.user.create({ data: { discordId: name, discordName: name } })).id;
    for (const [userId, communityId] of [[ids.leader, ids.community], [ids.nonmember, ids.community], [ids.outsider, ids.other]]) {
      await db.membership.create({ data: { userId, communityId, status: "ACTIVE", joinedAt: new Date() } });
    }
    ids.game = (await db.game.create({ data: { name: "Minecraft", source: "MANUAL", addedById: ids.leader } })).id;
    ids.team = (await db.communityTeam.create({ data: { communityId: ids.community, gameId: ids.game, createdById: ids.leader, captainId: ids.leader, name: "Expédition", description: "Aventure durable en équipe.", platform: "PC", maxMembers: 50 } })).id;
    await db.communityTeamMember.create({ data: { communityId: ids.community, teamId: ids.team, userId: ids.leader } });
  });

  // `listCommunityTeams` ne montre que les soirées à venir (`date >= wallClockNow()`), donc la
  // fixture ne peut pas figer un instant : une date en dur finit toujours par passer et le test
  // échoue sans qu'aucun code produit n'ait changé.
  const sessionDate = () => new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);

  const create = (createdById: string, communityId: string | null, communityTeamId?: string, notifiedUserIds: string[] = []) => db.$transaction((tx) => createVotingSessionInTransaction(tx, {
    date: sessionDate(), votingDeadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
    customReminderMessage: null, reminderTimings: [1440, 120], notifiedUserIds, createdById,
    announceViaBot: false, communityId, ...(communityTeamId ? { communityTeamId } : {}),
  } as Parameters<typeof createVotingSessionInTransaction>[1]));

  it("attache la soirée au projet, la montre dans l'équipe au créateur, sans élargir la confidentialité", async () => {
    const session = await create(ids.leader, ids.community, ids.team);
    expect(session.communityTeamId).toBe(ids.team);
    const [leaderTeam] = await teams.listCommunityTeams(ids.leader, ids.community);
    expect(leaderTeam.sessions.map(({ id }) => id)).toContain(session.id);
    await db.communityTeamMember.create({ data: { communityId: ids.community, teamId: ids.team, userId: ids.nonmember } });
    const [memberTeam] = await teams.listCommunityTeams(ids.nonmember, ids.community);
    expect(memberTeam.sessions.map(({ id }) => id)).not.toContain(session.id);
    const legacy = await create(ids.leader, ids.community);
    expect(legacy.communityTeamId).toBeNull();
  });

  it("refuse une équipe d'une autre communauté, un non-membre et un membre qui n'est pas capitaine", async () => {
    await expect(create(ids.leader, ids.other, ids.team)).rejects.toThrow();
    await expect(create(ids.nonmember, ids.community, ids.team)).rejects.toThrow();
    await db.communityTeamMember.create({ data: { communityId: ids.community, teamId: ids.team, userId: ids.nonmember } });
    await expect(create(ids.nonmember, ids.community, ids.team)).rejects.toThrow("invalid_session_team_link");
    await db.community.update({ where: { id: ids.community }, data: { communityTeamsEnabled: false } });
    await expect(create(ids.leader, ids.community, ids.team)).rejects.toThrow();
    expect(await db.session.count()).toBe(0);
  });

  it("l’invitation à une soirée d’équipe est indépendante de l’équipe principale et révocable", async () => {
    const otherTeam = await db.communityTeam.create({ data: {
      communityId: ids.community, gameId: ids.game, createdById: ids.nonmember, captainId: ids.nonmember,
      name: "Autre équipe", description: "Équipe indépendante.", platform: "PC", maxMembers: 5,
    } });
    await db.communityTeamMember.create({ data: { communityId: ids.community, teamId: otherTeam.id, userId: ids.nonmember } });
    const session = await create(ids.leader, ids.community, ids.team);

    const invite = await sessionAccess.inviteToSession(session.id, ids.leader, ids.nonmember);
    expect(invite?.status).toBe("ACTIVE");
    expect(await sessionAccess.canAccessSession(ids.nonmember, session.id)).toBe(true);
    expect(await db.communityTeamMember.findUnique({ where: { communityId_userId: { communityId: ids.community, userId: ids.nonmember } } })).toMatchObject({ teamId: otherTeam.id });
    expect(await sessionAccess.revokeSessionInvite(session.id, ids.nonmember, ids.leader)).toBe(true);
    expect(await sessionAccess.revokeSessionInvite(session.id, ids.nonmember, ids.leader)).toBe(false);
    expect(await sessionAccess.canAccessSession(ids.nonmember, session.id)).toBe(false);
  });

  it("le capitaine crée une soirée d’équipe pour dix membres en persistant seulement les cases confirmées", async () => {
    const checkedIds: string[] = [];
    for (let index = 0; index < 9; index++) {
      const user = await db.user.create({ data: { discordId: `team-night-${index}`, discordName: `Membre ${index}` } });
      await db.membership.create({ data: { userId: user.id, communityId: ids.community, status: "ACTIVE", joinedAt: new Date() } });
      await db.communityTeamMember.create({ data: { communityId: ids.community, teamId: ids.team, userId: user.id } });
      checkedIds.push(user.id);
    }
    const session = await create(ids.leader, ids.community, ids.team, checkedIds);
    expect(session.communityTeamId).toBe(ids.team);
    expect(await db.sessionInvite.count({ where: { sessionId: session.id, status: "ACTIVE" } })).toBe(9);
    expect((await db.sessionInvite.findMany({ where: { sessionId: session.id, status: "ACTIVE" }, select: { userId: true } })).map(({ userId }) => userId).sort()).toEqual(checkedIds.sort());
    expect(await db.sessionInvite.count({ where: { sessionId: session.id, userId: ids.nonmember } })).toBe(0);
  });
});
