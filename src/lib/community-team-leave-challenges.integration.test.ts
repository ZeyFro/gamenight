import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * Départ et dissolution d'équipe face aux défis Tower : seul un défi d'ÉQUIPE en cours de cette équipe bloque ; un défi SOLO
 * (`teamId` nul) reste au joueur et ne bloque jamais. PostgreSQL jetable (`TEST_DATABASE_URL`), jamais Neon ; aucun appel Discord.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

describe.skipIf(!TEST_DATABASE_URL)("équipes : défis en cours et départ (PostgreSQL isolé)", () => {
  let db: PrismaClient;
  let teams: typeof import("./community-teams");
  let rules: typeof import("./community-team-command-rules");
  const ids: Record<string, string> = {};
  const HOUR = 3_600_000;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    teams = await import("./community-teams");
    rules = await import("./community-team-command-rules");
  });
  afterAll(async () => { await db?.$disconnect(); });

  let discordSeq = 0;
  const addUser = async (name: string) => {
    const user = await db.user.create({ data: { discordId: String(2_000_000_000_000_000 + ++discordSeq), discordName: name } });
    await db.membership.create({ data: { userId: user.id, communityId: ids.community, status: "ACTIVE", joinedAt: new Date(Date.now() - 30 * 24 * HOUR) } });
    return user.id;
  };
  const makeTeam = async (name: string, memberIds: string[]) => {
    const team = await db.communityTeam.create({ data: { communityId: ids.community, createdById: memberIds[0], captainId: memberIds[0], name, description: "", platform: "PC", maxMembers: 50 } });
    for (const userId of memberIds) await db.communityTeamMember.create({ data: { communityId: ids.community, teamId: team.id, userId } });
    return team.id;
  };
  let key = 0;
  const attempt = async (userId: string, teamId: string | null, extra: { status?: "ASSIGNED" | "SUBMITTED" | "APPROVED"; expiresInHours?: number } = {}) => {
    // La base impose expiresAt = assignedAt + 48 h.
    const assignedAt = new Date(Date.now() + ((extra.expiresInHours ?? 47) - 48) * HOUR);
    return db.towerChallengeAttempt.create({ data: {
      communityId: ids.community, userId, teamId, definitionId: ids.definition, requestKey: `k-${++key}-${userId}`,
      title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1, assignedAt,
      expiresAt: new Date(assignedAt.getTime() + 48 * HOUR), status: extra.status ?? "ASSIGNED",
      ...(extra.status === "APPROVED" ? { rewardedAt: new Date() } : {}),
      ...(extra.status === "SUBMITTED" ? { submittedAt: new Date(), proofText: "preuve", proofChannelId: "300000000000000001", proofMessageId: "300000000000000002" } : {}),
    } });
  };
  const participate = (attemptId: string, userId: string) => db.towerChallengeAttemptParticipant.create({ data: { communityId: ids.community, attemptId, userId, confirmedAt: new Date() } });
  const leave = (userId: string, teamId: string, confirmDissolution = false) => teams.leaveCommunityTeam(userId, ids.community, teamId, { confirmDissolution });
  const memberOf = (teamId: string, userId: string) => db.communityTeamMember.count({ where: { teamId, userId } });

  beforeEach(async () => {
    await db.$executeRawUnsafe(
      `TRUNCATE "TowerChallengeAttemptParticipant", "TowerChallengeAttempt", "TowerChallengeDefinition", "CommunityTeamMember", "CommunityTeam", "Membership", "User", "Community" CASCADE`,
    );
    ids.community = (await db.community.create({ data: { slug: "tower-leave", name: "The Tower", status: "ACTIVE", communityTeamsEnabled: true, discordGuildId: "100000000000000011" } })).id;
    ids.definition = (await db.towerChallengeDefinition.create({ data: { communityId: ids.community, title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1 } })).id;
    ids.leader = await addUser("Chef");
    ids.bob = await addUser("Bob");
  });

  it("un membre avec un défi SOLO en cours quitte l'équipe ; son défi solo est intact", async () => {
    const teamId = await makeTeam("Apex Squad", [ids.leader, ids.bob]);
    const solo = await attempt(ids.bob, null);
    expect(await leave(ids.bob, teamId)).toBe("left");
    expect(await memberOf(teamId, ids.bob)).toBe(0);
    expect(await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: solo.id } })).toMatchObject({ userId: ids.bob, teamId: null, status: "ASSIGNED", rejectedAt: null, archivedAt: null });
  });

  it("le dernier membre avec un défi SOLO en cours dissout l'équipe (après confirmation) ; son défi solo est intact", async () => {
    const teamId = await makeTeam("Solo Squad", [ids.leader]);
    const solo = await attempt(ids.leader, null);
    expect(await leave(ids.leader, teamId)).toBe("confirm_dissolution");
    expect(await leave(ids.leader, teamId, true)).toBe("dissolved_last_member");
    expect(await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: solo.id } })).toMatchObject({ teamId: null, status: "ASSIGNED" });
  });

  it("un membre PARTICIPANT à un défi d'équipe en cours de SON équipe est refusé, avec le message de la fonction partagée", async () => {
    const teamId = await makeTeam("Apex Squad", [ids.leader, ids.bob]);
    const teamAttempt = await attempt(ids.leader, teamId);
    await participate(teamAttempt.id, ids.bob);
    const result = await leave(ids.bob, teamId);
    expect(result).toBe("active_challenges");
    expect(rules.teamLeaveBlockMessage(result as "active_challenges")).toContain("défi en cours");
    expect(await memberOf(teamId, ids.bob)).toBe(1);
  });

  it("un défi d'équipe soumis au vote bloque aussi le départ du participant", async () => {
    const teamId = await makeTeam("Apex Squad", [ids.leader, ids.bob]);
    await participate((await attempt(ids.leader, teamId, { status: "SUBMITTED" })).id, ids.bob);
    expect(await leave(ids.bob, teamId)).toBe("active_challenges");
  });

  it("un défi d'équipe en cours dont le membre n'est pas participant ne l'empêche pas de partir", async () => {
    const teamId = await makeTeam("Apex Squad", [ids.leader, ids.bob]);
    await attempt(ids.leader, teamId);
    expect(await leave(ids.bob, teamId)).toBe("left");
  });

  it("le défi d'équipe d'une AUTRE équipe ne bloque pas", async () => {
    const mine = await makeTeam("Apex Squad", [ids.leader, ids.bob]);
    const otherLeader = await addUser("Autre");
    const other = await makeTeam("Autre Squad", [otherLeader]);
    await participate((await attempt(otherLeader, other)).id, ids.bob);
    expect(await leave(ids.bob, mine)).toBe("left");
  });

  it("un ancien défi d'équipe terminé ou expiré ne bloque pas (même pour le dernier membre)", async () => {
    const teamId = await makeTeam("Solo Squad", [ids.leader]);
    await attempt(ids.leader, teamId, { status: "APPROVED" });
    await attempt(ids.leader, teamId, { status: "ASSIGNED", expiresInHours: -24 });
    expect(await leave(ids.leader, teamId)).toBe("confirm_dissolution");
    expect(await leave(ids.leader, teamId, true)).toBe("dissolved_last_member");
  });

  it("le dernier membre avec un défi d'équipe en cours de son équipe est refusé (dissolution bloquée)", async () => {
    const teamId = await makeTeam("Solo Squad", [ids.leader]);
    await attempt(ids.leader, teamId);
    expect(await leave(ids.leader, teamId, true)).toBe("active_challenges");
    expect(await memberOf(teamId, ids.leader)).toBe(1);
  });

  it("créateur seul sans aucun défi : inchangé (confirmation puis dissolution)", async () => {
    const teamId = await makeTeam("Solo Squad", [ids.leader]);
    expect(await leave(ids.leader, teamId)).toBe("confirm_dissolution");
    expect(await leave(ids.leader, teamId, true)).toBe("dissolved_last_member");
  });
});
