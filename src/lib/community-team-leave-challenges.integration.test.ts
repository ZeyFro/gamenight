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
  let tower: typeof import("./tower-challenges");
  const ids: Record<string, string> = {};
  const HOUR = 3_600_000;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    teams = await import("./community-teams");
    rules = await import("./community-team-command-rules");
    tower = await import("./tower-challenges");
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
  const attempt = async (userId: string, teamId: string | null, extra: { status?: "ASSIGNED" | "SUBMITTED" | "APPROVED"; expiresInHours?: number; title?: string } = {}) => {
    // La base impose expiresAt = assignedAt + 48 h.
    const assignedAt = new Date(Date.now() + ((extra.expiresInHours ?? 47) - 48) * HOUR);
    return db.towerChallengeAttempt.create({ data: {
      communityId: ids.community, userId, teamId, definitionId: ids.definition, requestKey: `k-${++key}-${userId}`,
      title: extra.title ?? "Défi", instructions: "Réaliser le défi.", rewardFloors: 1, assignedAt,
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
      `TRUNCATE "TowerChallengeAttemptParticipant", "TowerChallengeAttempt", "TowerChallengeDefinition", "CommunityTeamMember", "CommunityTeam", "SensitiveOperationLog", "Membership", "User", "Community" CASCADE`,
    );
    ids.community = (await db.community.create({ data: { slug: "tower-leave", name: "The Tower", status: "ACTIVE", communityTeamsEnabled: true, discordGuildId: "100000000000000011" } })).id;
    ids.definition = (await db.towerChallengeDefinition.create({ data: { communityId: ids.community, title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1 } })).id;
    ids.leader = await addUser("Chef");
    ids.bob = await addUser("Bob");
  });

  const discordIdOf = async (userId: string) => (await db.user.findUniqueOrThrow({ where: { id: userId }, select: { discordId: true } })).discordId;
  const retireTeam = async (userId: string, guildId = "100000000000000011") => tower.retireTeamTowerChallenge({
    guildId, memberId: await discordIdOf(userId), adminUserId: await discordIdOf(ids.admin),
  });
  const retireLogs = () => db.sensitiveOperationLog.count({ where: { action: "tower.admin_retire" } });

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
    expect(rules.teamLeaveBlockMessage(result as "active_challenges")).toContain("défi de famille en cours");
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

  describe("/tower-admin retirer-defi equipe:true", () => {
    beforeEach(async () => { ids.admin = await addUser("Arbitre"); });

    it("clôt le défi d'équipe en cours comme REJETÉ (ni XP ni victoire, rien de supprimé), journalise, puis le départ devient possible", async () => {
      const teamId = await makeTeam("Apex Squad", [ids.leader, ids.bob]);
      const live = await attempt(ids.leader, teamId, { title: "Joue 1 partie complète" });
      await participate(live.id, ids.bob);
      expect(await leave(ids.bob, teamId)).toBe("active_challenges");

      expect(await retireTeam(ids.bob)).toEqual({ status: "RETIRED_TEAM" });
      const closed = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: live.id } });
      expect(closed).toMatchObject({ status: "REJECTED", rewardedAt: null, teamId });
      expect(closed.rejectedAt).not.toBeNull();
      expect(closed.archivedAt).not.toBeNull();
      expect(await db.towerChallengeProgress.count()).toBe(0);
      expect(await retireLogs()).toBe(1);
      expect(await db.sensitiveOperationLog.findFirstOrThrow({ where: { action: "tower.admin_retire" } }))
        .toMatchObject({ actorId: ids.admin, communityRef: ids.community, target: teamId, outcome: "ok" });

      expect(await leave(ids.bob, teamId)).toBe("left");
      // Rejeu : plus rien à retirer, aucune écriture ni journal de plus.
      expect(await retireTeam(ids.leader)).toEqual({ status: "NO_ACTIVE_TEAM" });
      expect(await retireLogs()).toBe(1);
    });

    it("n'atteint ni une autre équipe, ni une autre communauté, ni le défi solo du joueur, ni un défi soumis au vote", async () => {
      const mine = await makeTeam("Apex Squad", [ids.leader, ids.bob]);
      const otherLeader = await addUser("Autre");
      const other = await makeTeam("Autre Squad", [otherLeader]);
      const otherAttempt = await attempt(otherLeader, other);
      const solo = await attempt(ids.bob, null);
      const foreign = await db.community.create({ data: { slug: "autre-serveur", name: "Autre", status: "ACTIVE", communityTeamsEnabled: true, discordGuildId: "100000000000000099" } });
      expect(await retireTeam(ids.bob, "100000000000000099")).toEqual({ status: "NO_TEAM" });
      expect(foreign.id).toBeTruthy();

      // Pas de défi d'équipe : rien n'est écrit, le défi solo reste intact.
      expect(await retireTeam(ids.bob)).toEqual({ status: "NO_ACTIVE_TEAM" });
      expect(await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: solo.id } })).toMatchObject({ status: "ASSIGNED", archivedAt: null });

      // Défi de MON équipe retiré : celui de l'autre équipe est intact.
      const live = await attempt(ids.leader, mine);
      expect(await retireTeam(ids.bob)).toEqual({ status: "RETIRED_TEAM" });
      expect(await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: live.id } })).toMatchObject({ status: "REJECTED" });
      expect(await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: otherAttempt.id } })).toMatchObject({ status: "ASSIGNED", archivedAt: null });
      expect(await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: solo.id } })).toMatchObject({ status: "ASSIGNED", archivedAt: null });

      // Soumis au vote : jamais retiré.
      const voted = await makeTeam("Vote Squad", [await addUser("Votant")]);
      const votedMember = (await db.communityTeamMember.findFirstOrThrow({ where: { teamId: voted } })).userId;
      await attempt(votedMember, voted, { status: "SUBMITTED" });
      expect(await retireTeam(votedMember)).toEqual({ status: "SUBMITTED" });
      expect(await retireLogs()).toBe(1);
    });

    it("joueur inconnu ou sans équipe : refus clair, rien n'est écrit", async () => {
      const loner = await addUser("Solitaire");
      expect(await retireTeam(loner)).toEqual({ status: "NO_TEAM" });
      expect(await tower.retireTeamTowerChallenge({ guildId: "100000000000000011", memberId: "999999999999999999", adminUserId: await discordIdOf(ids.admin) }))
        .toEqual({ status: "MEMBER_NOT_FOUND" });
      expect(await retireTeam(ids.leader, "111111111111111111")).toEqual({ status: "UNAVAILABLE" });
      expect(await retireLogs()).toBe(0);
    });
  });

  describe("message de blocage de /equipe quitter", () => {
    it("nomme le défi qui bloque (titre tronqué proprement) et dit à qui s'adresser", async () => {
      const teamId = await makeTeam("Apex Squad", [ids.leader, ids.bob]);
      const longTitle = "Joue 1 partie complète avec un personnage que tu n'as jamais joué auparavant dans cette saison";
      await participate((await attempt(ids.leader, teamId, { title: longTitle })).id, ids.bob);
      const result = await leave(ids.bob, teamId);
      expect(result).toBe("active_challenges");
      const scopedDb = (await import("./community-scoped-client")).scopedPrisma({ communityIds: [ids.community], includesDefault: false });
      const title = rules.challengeTitleForMessage(await teams.blockingTeamChallengeTitle(scopedDb as never, ids.community, teamId));
      expect(title).not.toBeNull();
      expect(Array.from(title ?? "").length).toBeLessThanOrEqual(60);
      expect(title).toMatch(/…$/);
      const message = rules.teamLeaveBlockMessage("active_challenges", { challengeTitle: title });
      expect(message).toContain(title);
      expect(message).toContain("/tower-admin retirer-defi");
      expect(message).toContain("arbitre");
    });

    it("un défi solo ne bloque toujours pas et n'est jamais nommé", async () => {
      const teamId = await makeTeam("Apex Squad", [ids.leader, ids.bob]);
      await attempt(ids.bob, null, { title: "Défi solo" });
      const scopedDb = (await import("./community-scoped-client")).scopedPrisma({ communityIds: [ids.community], includesDefault: false });
      expect(await teams.blockingTeamChallengeTitle(scopedDb as never, ids.community, teamId)).toBeNull();
      expect(await leave(ids.bob, teamId)).toBe("left");
    });
  });
});
