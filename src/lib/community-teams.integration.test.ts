import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[community-teams] TEST_DATABASE_URL absente : tests PostgreSQL ignorés.");

import { fillTeamToSize } from "./test-helpers/fill-team";

describe.skipIf(!TEST_DATABASE_URL)("équipes communautaires : PostgreSQL isolé", () => {
  let db: import("@prisma/client").PrismaClient;
  let teams: typeof import("./community-teams");
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    teams = await import("./community-teams");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe(`TRUNCATE "CommunityTeamMember", "CommunityTeam", "Membership", "User", "Game", "Community" CASCADE`);
    ids.community = (await db.community.create({ data: { slug: "tower-teams", name: "The Tower", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    ids.other = (await db.community.create({ data: { slug: "other-teams", name: "Other", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    for (const name of ["leader", "member", "racer", "otherMember"]) {
      ids[name] = (await db.user.create({ data: { discordId: name, discordName: name } })).id;
    }
    for (const [userId, communityId] of [[ids.leader, ids.community], [ids.member, ids.community], [ids.racer, ids.community], [ids.otherMember, ids.other]]) {
      await db.membership.create({ data: { userId, communityId, status: "ACTIVE", joinedAt: new Date() } });
    }
    ids.game = (await db.game.create({ data: { name: "Valheim", source: "MANUAL", addedById: ids.leader } })).id;
  });

  it("creates a project with its leader, enforces capacity under concurrent joins, and allows leaving", async () => {
    expect(await teams.getCommunityTeamsCommunityId(ids.leader)).toBe(ids.community);
    expect(await teams.createCommunityTeam({ userId: ids.leader, communityId: ids.community, gameId: ids.game, name: "Expédition", description: "Construire et explorer ensemble.", platform: "PC", maxMembers: 50 })).toBe("created");
    let [row] = await db.communityTeam.findMany({ where: { communityId: ids.community }, include: { members: true } });
    expect(row.members).toHaveLength(1);
    // Règle des 50 : il ne reste qu'UNE place, deux inscriptions simultanées s'y disputent.
    await fillTeamToSize(db, ids.community, row.id, 49);

    const joins = await Promise.all([
      teams.joinCommunityTeam(ids.member, ids.community, row.id),
      teams.joinCommunityTeam(ids.racer, ids.community, row.id),
    ]);
    expect(joins.filter((r) => r === "joined")).toHaveLength(1);
    expect(joins.filter((r) => r === "full")).toHaveLength(1);
    expect(await db.communityTeamMember.count({ where: { teamId: row.id } })).toBe(50);
    row = await db.communityTeam.findFirstOrThrow({ where: { id: row.id }, include: { members: true } });
    const joined = row.members.find((m) => m.userId === ids.member || m.userId === ids.racer)!;
    // Les comptes de remplissage s'en vont : il ne reste que le chef et la personne qui a obtenu la dernière place.
    await db.communityTeamMember.deleteMany({ where: { teamId: row.id, userId: { notIn: [ids.leader, joined.userId] } } });
    expect(await teams.leaveCommunityTeam(joined.userId, ids.community, row.id)).toBe("left");
    expect(await teams.leaveCommunityTeam(ids.leader, ids.community, row.id)).toBe("confirm_dissolution");
    expect(await teams.leaveCommunityTeam(ids.leader, ids.community, row.id, { confirmDissolution: true })).toBe("dissolved_last_member");
    expect(await db.communityTeamMember.count({ where: { teamId: row.id } })).toBe(0);
  });

  it("non-régression : une équipe créée par l'ancien projet avec maxMembers 4 n'est plus plafonnée à 4 (règle des 50)", async () => {
    const legacy = await db.communityTeam.create({ data: { communityId: ids.community, gameId: ids.game, createdById: ids.leader, captainId: ids.leader, name: "Ancienne équipe", description: "Équipe de l'ancien projet limité.", platform: "PC", maxMembers: 4, isRecruiting: true } });
    await db.communityTeamMember.create({ data: { communityId: ids.community, teamId: legacy.id, userId: ids.leader } });
    await fillTeamToSize(db, ids.community, legacy.id, 4);
    expect(await db.communityTeamMember.count({ where: { teamId: legacy.id } })).toBe(4);
    expect(await teams.joinCommunityTeam(ids.member, ids.community, legacy.id)).toBe("joined");
    expect((await teams.listCommunityTeams(ids.leader, ids.community)).find((team) => team.id === legacy.id)?._count.members).toBe(5);
    // La limite reste atteignable : à 50 membres, l'équipe est complète.
    await fillTeamToSize(db, ids.community, legacy.id, 50);
    expect(await teams.joinCommunityTeam(ids.racer, ids.community, legacy.id)).toBe("full");
    expect(await db.communityTeamMember.count({ where: { teamId: legacy.id } })).toBe(50);
  });

  it("limits teams to 8 and blocks joining or creating a second team", async () => {
    const input = { communityId: ids.community, gameId: ids.game, description: "Exploration sur la durée.", platform: "PC", maxMembers: 8 };
    expect(await teams.createCommunityTeam({ ...input, userId: ids.leader, name: "Équipe A" })).toBe("created");
    expect(await teams.createCommunityTeam({ ...input, userId: ids.leader, name: "Équipe B" })).toBe("already_team");
    expect(await teams.createCommunityTeam({ ...input, userId: ids.member, name: "Équipe B" })).toBe("created");
    const all = await db.communityTeam.findMany({ where: { communityId: ids.community }, orderBy: { name: "asc" } });
    expect(await teams.joinCommunityTeam(ids.leader, ids.community, all[1].id)).toBe("already_team");
    expect(await db.communityTeamMember.count({ where: { communityId: ids.community, userId: ids.leader } })).toBe(1);
  });

  it.each([0, 25])("compte les créations des dernières 24 h, même après dissolution (ancienne création : %i h)", async (oldHours) => {
    const now = Date.now();
    for (let i = 0; i < 3; i++) {
      await db.communityTeam.create({ data: { communityId: ids.community, gameId: ids.game,
        createdById: ids.leader, captainId: ids.leader, name: "Ancienne équipe " + i,
        description: "Projet historique sans membres.", platform: "PC", maxMembers: 4,
        isRecruiting: false, createdAt: new Date(now - (i === 0 ? oldHours : 1) * 3600000) } });
    }
    const result = await teams.createCommunityTeam({ userId: ids.leader, communityId: ids.community,
      gameId: ids.game, name: "Nouvelle tentative", description: "Projet collectif dans la limite.", platform: "PC", maxMembers: 4 });
    expect(result).toBe(oldHours === 0 ? "limit" : "created");
    expect(await db.communityTeam.count({ where: { communityId: ids.community } })).toBe(oldHours === 0 ? 3 : 4);
  });

  it("enforces seven days after a departure, including simultaneous admissions", async () => {
    const input = { communityId: ids.community, gameId: ids.game, description: "Projet d'équipe durable.", platform: "PC", maxMembers: 8 };
    expect(await teams.createCommunityTeam({ ...input, userId: ids.leader, name: "Équipe A" })).toBe("created");
    expect(await teams.createCommunityTeam({ ...input, userId: ids.member, name: "Équipe B" })).toBe("created");
    const first = await db.communityTeam.findFirstOrThrow({ where: { communityId: ids.community, createdById: ids.leader } });
    const second = await db.communityTeam.findFirstOrThrow({ where: { communityId: ids.community, createdById: ids.member } });
    expect(await teams.joinCommunityTeam(ids.racer, ids.community, first.id)).toBe("joined");
    expect(await teams.leaveCommunityTeam(ids.racer, ids.community, first.id)).toBe("left");
    expect(await teams.joinCommunityTeam(ids.racer, ids.community, second.id)).toBe("cooldown");
    await db.membership.update({
      where: { communityId_userId: { communityId: ids.community, userId: ids.racer } },
      data: { lastTeamLeftAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
    });
    const outcomes = await Promise.all([
      teams.joinCommunityTeam(ids.racer, ids.community, first.id),
      teams.joinCommunityTeam(ids.racer, ids.community, second.id),
    ]);
    expect(outcomes.filter((result) => result === "joined")).toHaveLength(1);
    expect(await db.communityTeamMember.count({ where: { communityId: ids.community, userId: ids.racer } })).toBe(1);
  });

  it("transfers leadership after fourteen days only to an active teammate", async () => {
    const input = { communityId: ids.community, gameId: ids.game, description: "Exploration longue et coopérative.", platform: "PC", maxMembers: 8 };
    expect(await teams.createCommunityTeam({ ...input, userId: ids.leader, name: "Vieille équipe" })).toBe("created");
    const [team] = await db.communityTeam.findMany({ where: { communityId: ids.community } });
    expect(await teams.joinCommunityTeam(ids.member, ids.community, team.id)).toBe("joined");
    expect(await teams.joinCommunityTeam(ids.racer, ids.community, team.id)).toBe("joined");
    await db.communityTeam.update({
      where: { id: team.id },
      data: { captainLastActivityAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) },
    });

    const { transferInactiveCommunityTeamCaptains } = await import("./community-team-handover");
    expect(await transferInactiveCommunityTeamCaptains(new Date(), true)).toMatchObject({ eligible: 1, transferred: 0 });
    expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).captainId).toBe(ids.leader);
    expect(await transferInactiveCommunityTeamCaptains(new Date(), false)).toMatchObject({ eligible: 1, transferred: 1 });
    expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).captainId).toBe(ids.member);
    expect(await transferInactiveCommunityTeamCaptains(new Date(), false)).toMatchObject({ transferred: 0 });
    // Sans recruteur : le membre actif le plus ancien, journalisé une seule fois (la simulation n'écrit rien).
    expect((await db.sensitiveOperationLog.findMany({ where: { action: "team.captain_handover", target: team.id }, select: { outcome: true } })).map((row) => row.outcome))
      .toEqual([`oldest_member:${ids.member}`]);
    expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).createdById).toBe(ids.leader);
  });

  it("ne montre pas comme passée une soirée encore à venir en heure murale (jamais `new Date()` réel)", async () => {
    await teams.createCommunityTeam({ userId: ids.leader, communityId: ids.community, gameId: ids.game, name: "Horloge", description: "Vérifie la frontière horaire.", platform: "PC", maxMembers: 4 });
    const team = await db.communityTeam.findFirstOrThrow({ where: { communityId: ids.community, name: "Horloge" } });
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      // 22:30 UTC = 23:30 à Paris (hiver). La soirée est à 23:00 heure murale : encore à venir.
      vi.setSystemTime(new Date("2026-01-15T22:30:00.000Z"));
      await db.session.create({
        data: {
          createdById: ids.leader, communityId: ids.community, communityTeamId: team.id,
          status: "SCHEDULED", visibility: "PUBLIC", date: new Date("2026-01-15T23:00:00.000Z"),
        },
      });
      const [listed] = await teams.listCommunityTeams(ids.leader, ids.community);
      expect(listed.sessions).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("après quatorze jours, le recruteur actif passe avant le membre le plus ancien", async () => {
    const input = { communityId: ids.community, gameId: ids.game, description: "Exploration longue et coopérative.", platform: "PC", maxMembers: 8 };
    expect(await teams.createCommunityTeam({ ...input, userId: ids.leader, name: "Équipe recruteur" })).toBe("created");
    const [team] = await db.communityTeam.findMany({ where: { communityId: ids.community } });
    expect(await teams.joinCommunityTeam(ids.member, ids.community, team.id)).toBe("joined");
    expect(await teams.joinCommunityTeam(ids.racer, ids.community, team.id)).toBe("joined");
    await db.communityTeamRecruiter.create({ data: { communityId: ids.community, teamId: team.id, userId: ids.racer } });
    await db.communityTeam.update({
      where: { id: team.id },
      data: { captainLastActivityAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) },
    });

    const { transferInactiveCommunityTeamCaptains } = await import("./community-team-handover");
    expect(await transferInactiveCommunityTeamCaptains(new Date(), false)).toMatchObject({ transferred: 1 });
    expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).captainId).toBe(ids.racer);
    // Journal des décisions : une ligne système, dans la même transaction que la passation.
    expect(await db.sensitiveOperationLog.findMany({ where: { action: "team.captain_handover", target: team.id }, select: { actorId: true, communityRef: true, outcome: true } }))
      .toEqual([{ actorId: null, communityRef: ids.community, outcome: `recruiter:${ids.racer}` }]);
  });

  it("ne transfère pas avant quatorze jours", async () => {
    const input = { communityId: ids.community, gameId: ids.game, description: "Exploration longue et coopérative.", platform: "PC", maxMembers: 8 };
    expect(await teams.createCommunityTeam({ ...input, userId: ids.leader, name: "Équipe récente" })).toBe("created");
    const [team] = await db.communityTeam.findMany({ where: { communityId: ids.community } });
    expect(await teams.joinCommunityTeam(ids.member, ids.community, team.id)).toBe("joined");
    await db.communityTeam.update({
      where: { id: team.id },
      data: { captainLastActivityAt: new Date(Date.now() - 13 * 24 * 60 * 60 * 1000) },
    });

    const { transferInactiveCommunityTeamCaptains } = await import("./community-team-handover");
    expect(await transferInactiveCommunityTeamCaptains(new Date(), false)).toMatchObject({ transferred: 0 });
    expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).captainId).toBe(ids.leader);
  });

  it("identité visuelle (§11.2) : le capitaine choisit couleur et emblème, un autre membre est refusé", async () => {
    await teams.createCommunityTeam({ userId: ids.leader, communityId: ids.community, gameId: ids.game, name: "Les Dragons", description: "Une équipe aux couleurs vives.", platform: "PC", maxMembers: 4 });
    const [team] = await db.communityTeam.findMany({ where: { communityId: ids.community } });
    expect(await teams.joinCommunityTeam(ids.member, ids.community, team.id)).toBe("joined");
    expect(await teams.setCommunityTeamIdentity(ids.member, ids.community, team.id, { color: "#00ff00", emblem: "🐺" })).toBe("missing");
    expect(await teams.setCommunityTeamIdentity(ids.otherMember, ids.community, team.id, { color: "#00ff00", emblem: "🐺" })).toBe("unavailable");
    expect(await teams.setCommunityTeamIdentity(ids.leader, ids.community, team.id, { color: "#ff0000", emblem: "🐉" })).toBe("saved");
    let [listed] = await teams.listCommunityTeams(ids.member, ids.community);
    expect([listed.color, listed.emblem]).toEqual(["#ff0000", "🐉"]);
    expect(await teams.setCommunityTeamIdentity(ids.leader, ids.community, team.id, { color: null, emblem: null })).toBe("saved");
    [listed] = await teams.listCommunityTeams(ids.member, ids.community);
    expect([listed.color, listed.emblem]).toEqual([null, null]);
  });

  it("does not list or mutate a project from another community scope", async () => {
    await teams.createCommunityTeam({ userId: ids.leader, communityId: ids.community, gameId: ids.game, name: "Projet Tower", description: "Expédition réservée à The Tower.", platform: "PC", maxMembers: 4 });
    await expect(teams.listCommunityTeams(ids.otherMember, ids.community)).resolves.toHaveLength(0);
    await expect(teams.joinCommunityTeam(ids.otherMember, ids.community, "missing-team")).resolves.toBe("unavailable");
  });

  it("keeps the project visible after its leader leaves and lets an active teammate take over", async () => {
    await teams.createCommunityTeam({ userId: ids.leader, communityId: ids.community, gameId: ids.game, name: "Long voyage", description: "Explorer ensemble pendant plusieurs semaines.", platform: "PC", maxMembers: 2 });
    await db.membership.update({ where: { communityId_userId: { communityId: ids.community, userId: ids.leader } }, data: { status: "LEFT" } });
    const [team] = await teams.listCommunityTeams(ids.member, ids.community);
    expect(team._count.members).toBe(0);
    expect(await teams.setCommunityTeamRecruitment(ids.member, ids.community, team.id, false)).toBe("missing");
    await teams.joinCommunityTeam(ids.member, ids.community, team.id);
    expect(await teams.setCommunityTeamRecruitment(ids.member, ids.community, team.id, false)).toBe("saved");
    const [closedTeam] = await teams.listCommunityTeams(ids.member, ids.community);
    expect(closedTeam.isRecruiting).toBe(false);
  });

  it("only lets the oldest active teammate take over recruitment after the leader leaves", async () => {
    await teams.createCommunityTeam({ userId: ids.leader, communityId: ids.community, gameId: ids.game, name: "Cartographes", description: "Explorer les terres inconnues ensemble.", platform: "PC", maxMembers: 4 });
    const [team] = await db.communityTeam.findMany({ where: { communityId: ids.community } });
    await db.membership.update({ where: { communityId_userId: { communityId: ids.community, userId: ids.leader } }, data: { status: "LEFT" } });
    await teams.joinCommunityTeam(ids.member, ids.community, team.id);
    await teams.joinCommunityTeam(ids.racer, ids.community, team.id);
    await expect(teams.setCommunityTeamRecruitment(ids.racer, ids.community, team.id, false)).resolves.toBe("missing");
    await expect(teams.setCommunityTeamRecruitment(ids.member, ids.community, team.id, false)).resolves.toBe("saved");
  });

  it("applique le délai de 7 jours au capitaine qui dissout, pas aux autres membres", async () => {
    const input = { communityId: ids.community, gameId: ids.game, description: "Projet collectif à dissoudre proprement.", platform: "PC", maxMembers: 4 };
    expect(await teams.createCommunityTeam({ ...input, userId: ids.leader, name: "Équipe Dissolution" })).toBe("created");
    const team = await db.communityTeam.findFirstOrThrow({ where: { communityId: ids.community, createdById: ids.leader } });
    expect(await teams.joinCommunityTeam(ids.member, ids.community, team.id)).toBe("joined");

    expect(await teams.dissolveCommunityTeam(ids.leader, ids.community, team.id)).toBe("dissolved");
    expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(0);

    expect(await teams.setCommunityTeamRecruitment(ids.leader, ids.community, team.id, true)).toBe("missing");
    expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).isRecruiting).toBe(false);
    expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(0);

    const [leaderMembership, memberMembership] = await Promise.all([
      db.membership.findUniqueOrThrow({ where: { communityId_userId: { communityId: ids.community, userId: ids.leader } }, select: { lastTeamLeftAt: true } }),
      db.membership.findUniqueOrThrow({ where: { communityId_userId: { communityId: ids.community, userId: ids.member } }, select: { lastTeamLeftAt: true } }),
    ]);
    expect(leaderMembership.lastTeamLeftAt).toBeInstanceOf(Date);
    expect(memberMembership.lastTeamLeftAt).toBeNull();

    expect(await teams.createCommunityTeam({ ...input, userId: ids.leader, name: "Retour trop tôt" })).toBe("cooldown");
    expect(await teams.createCommunityTeam({ ...input, userId: ids.member, name: "Nouvelle équipe libre" })).toBe("created");
  });

  describe("départ volontaire du capitaine", () => {
    const input = () => ({ userId: ids.leader, communityId: ids.community, gameId: ids.game, name: "Passation", description: "Projet avec passation du capitaine.", platform: "PC", maxMembers: 5 });
    const setup = async () => {
      await teams.createCommunityTeam(input());
      return db.communityTeam.findFirstOrThrow({ where: { communityId: ids.community, createdById: ids.leader } });
    };
    const join = (userId: string, teamId: string, joinedAt: Date) =>
      db.communityTeamMember.create({ data: { communityId: ids.community, teamId, userId, joinedAt } });
    const expectLeft = async (userId: string, teamId: string) => {
      expect(await db.communityTeamMember.count({ where: { teamId, userId } })).toBe(0);
      const m = await db.membership.findUniqueOrThrow({ where: { communityId_userId: { communityId: ids.community, userId } }, select: { lastTeamLeftAt: true } });
      expect(m.lastTeamLeftAt).toBeInstanceOf(Date);
    };

    it("passe la main au plus ancien membre actif puis sort avec le délai de 7 jours", async () => {
      const team = await setup();
      await join(ids.racer, team.id, new Date("2030-01-02"));
      await join(ids.member, team.id, new Date("2030-01-03"));
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id)).toBe("left");
      expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).captainId).toBe(ids.racer);
      await expectLeft(ids.leader, team.id);
      expect(await teams.createCommunityTeam({ ...input(), name: "Trop tôt" })).toBe("cooldown");
    });

    it("départage une égalité de joinedAt par userId", async () => {
      const team = await setup();
      const same = new Date("2030-01-02");
      await join(ids.racer, team.id, same);
      await join(ids.member, team.id, same);
      const [first] = [ids.racer, ids.member].sort();
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id)).toBe("left");
      expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).captainId).toBe(first);
    });

    it("ignore les membres non actifs", async () => {
      const team = await setup();
      await join(ids.racer, team.id, new Date("2030-01-02"));
      await join(ids.member, team.id, new Date("2030-01-03"));
      await db.membership.update({ where: { communityId_userId: { communityId: ids.community, userId: ids.racer } }, data: { status: "LEFT" } });
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id)).toBe("left");
      expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).captainId).toBe(ids.member);
    });

    it("demande confirmation puis dissout l'équipe quand le dernier membre actif la quitte", async () => {
      const team = await setup();
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id)).toBe("confirm_dissolution");
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(1);
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id, { confirmDissolution: true })).toBe("dissolved_last_member");
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(0);
      expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).isRecruiting).toBe(false);
      const membership = await db.membership.findUniqueOrThrow({ where: { communityId_userId: { communityId: ids.community, userId: ids.leader } }, select: { lastTeamLeftAt: true } });
      expect(membership.lastTeamLeftAt).toBeInstanceOf(Date);

      await join(ids.racer, team.id, new Date("2030-01-02"));
      await db.membership.update({ where: { communityId_userId: { communityId: ids.community, userId: ids.racer } }, data: { status: "LEFT" } });
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id)).toBe("missing");
    });

    it("applique les blocages de dissolution au dernier membre", async () => {
      const team = await setup();
      await db.discordTeamSpace.create({ data: { teamId: team.id, communityId: ids.community,
        guildId: "guild-last", channelId: "chan-last", voiceChannelId: "voice-last" } });
      const report = await db.moderationReport.create({ data: { communityId: ids.community, guildId: "guild-last",
        channelId: "chan-last", messageId: "msg-last", authorDiscordId: "author", reporterDiscordId: "reporter",
        messageUrl: "https://discord.com/channels/guild-last/chan-last/msg-last", excerpt: "message signalé" } });
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id, { confirmDissolution: true })).toBe("open_report_or_appeal");
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(1);
      await db.moderationReport.update({ where: { id: report.id }, data: { closedAt: new Date() } });

      const definition = await db.towerChallengeDefinition.create({ data: { communityId: ids.community,
        title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1 } });
      await db.towerChallengeAttempt.create({ data: { communityId: ids.community, userId: ids.leader,
        teamId: team.id, definitionId: definition.id, requestKey: "req-last", title: "Défi",
        instructions: "Réaliser le défi.", rewardFloors: 1, assignedAt: new Date("2030-01-01T00:00:00Z"),
        expiresAt: new Date("2030-01-03T00:00:00Z") } });
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id, { confirmDissolution: true })).toBe("active_challenges");
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(1);
    });

    it("D5 : une contestation Tower ouverte bloque aussi le départ du dernier membre (mêmes blocages que la dissolution)", async () => {
      const team = await setup();
      const definition = await db.towerChallengeDefinition.create({ data: { communityId: ids.community, title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1 } });
      const attempt = await db.towerChallengeAttempt.create({ data: { communityId: ids.community, userId: ids.leader, teamId: team.id,
        definitionId: definition.id, requestKey: "req-last-appeal", title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1,
        assignedAt: new Date("2030-01-01T00:00:00Z"), expiresAt: new Date("2030-01-03T00:00:00Z"), status: "REJECTED", rejectedAt: new Date("2030-01-03T01:00:00Z") } });
      const appeal = await db.towerChallengeAppeal.create({ data: { communityId: ids.community, attemptId: attempt.id, authorUserId: ids.leader, reason: "Contestation du verdict.", dueAt: new Date("2030-01-08") } });
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id, { confirmDissolution: true })).toBe("open_report_or_appeal");
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(1);
      await db.towerChallengeAppeal.update({ where: { id: appeal.id }, data: { status: "UPHELD", decidedAt: new Date() } });
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id, { confirmDissolution: true })).toBe("dissolved_last_member");
    });

    it("D5 : le dernier membre ACTIF qui n'est PAS capitaine (capitaine parti) applique les mêmes blocages et la même confirmation, puis vide toute l'équipe", async () => {
      const team = await setup();
      await join(ids.racer, team.id, new Date("2030-01-02"));
      // Le capitaine n'est plus membre actif du serveur : sa ligne d'équipe reste, mais il ne compte plus.
      await db.membership.update({ where: { communityId_userId: { communityId: ids.community, userId: ids.leader } }, data: { status: "LEFT" } });
      await db.discordTeamSpace.create({ data: { teamId: team.id, communityId: ids.community, guildId: "guild-nc", channelId: "chan-nc", voiceChannelId: "voice-nc" } });
      const report = await db.moderationReport.create({ data: { communityId: ids.community, guildId: "guild-nc", channelId: "chan-nc", messageId: "msg-nc",
        authorDiscordId: "author", reporterDiscordId: "reporter", messageUrl: "https://discord.com/channels/guild-nc/chan-nc/msg-nc", excerpt: "message signalé" } });
      // Même blocage qu'à la dissolution manuelle, même quand la personne n'est pas capitaine.
      expect(await teams.leaveCommunityTeam(ids.racer, ids.community, team.id, { confirmDissolution: true })).toBe("open_report_or_appeal");
      await db.moderationReport.update({ where: { id: report.id }, data: { closedAt: new Date() } });
      // Même confirmation : sans elle, rien ne bouge (avant D5 le départ passait en silence et laissait une équipe vide avec ses salons).
      expect(await teams.leaveCommunityTeam(ids.racer, ids.community, team.id)).toBe("confirm_dissolution");
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(2);
      expect(await teams.leaveCommunityTeam(ids.racer, ids.community, team.id, { confirmDissolution: true })).toBe("dissolved_last_member");
      // Toutes les lignes disparaissent (y compris celle du capitaine parti) : l'équipe est réellement vide pour l'exécution de la suppression.
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(0);
      expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).isRecruiting).toBe(false);
    });

    it("D5 « inscrite au journal » : la DISSOLUTION elle-même est journalisée au moment où elle est décidée (manuelle, dernier départ), file des espaces éteinte", async () => {
      await db.sensitiveOperationLog.deleteMany({ where: { action: "team.dissolve" } });
      const team = await setup();
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id)).toBe("confirm_dissolution");
      expect(await db.sensitiveOperationLog.count({ where: { action: "team.dissolve" } })).toBe(0);
      expect(await teams.leaveCommunityTeam(ids.leader, ids.community, team.id, { confirmDissolution: true })).toBe("dissolved_last_member");
      expect(await db.sensitiveOperationLog.findMany({ where: { action: "team.dissolve" }, select: { actorId: true, outcome: true, target: true } }))
        .toEqual([{ actorId: ids.leader, outcome: "last_leave", target: team.id }]);

      await db.sensitiveOperationLog.deleteMany({ where: { action: "team.dissolve" } });
      expect(await teams.createCommunityTeam({ ...input(), userId: ids.member, name: "Manuelle" })).toBe("created");
      const manual = await db.communityTeam.findFirstOrThrow({ where: { communityId: ids.community, createdById: ids.member } });
      expect(await teams.dissolveCommunityTeam(ids.member, ids.community, manual.id)).toBe("dissolved");
      expect(await db.sensitiveOperationLog.findMany({ where: { action: "team.dissolve" }, select: { actorId: true, outcome: true, target: true } }))
        .toEqual([{ actorId: ids.member, outcome: "manual", target: manual.id }]);
    });

    it("est atomique : un échec en fin de transaction annule la passation", async () => {
      const team = await setup();
      await join(ids.racer, team.id, new Date("2030-01-02"));
      await db.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION test_fail_membership() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'échec simulé'; END; $$ LANGUAGE plpgsql`);
      await db.$executeRawUnsafe(`CREATE TRIGGER test_fail_membership BEFORE UPDATE ON "Membership" FOR EACH ROW EXECUTE FUNCTION test_fail_membership()`);
      try {
        await expect(teams.leaveCommunityTeam(ids.leader, ids.community, team.id)).rejects.toThrow();
      } finally {
        await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS test_fail_membership ON "Membership"`);
        await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS test_fail_membership()`);
      }
      expect((await db.communityTeam.findUniqueOrThrow({ where: { id: team.id } })).captainId).toBe(ids.leader);
      expect(await db.communityTeamMember.count({ where: { teamId: team.id, userId: ids.leader } })).toBe(1);
    });
  });

  describe("blocage de dissolution par un signalement ou une contestation ouverte", () => {
    const setupTeam = async (suffix: string) => {
      await teams.createCommunityTeam({ userId: ids.leader, communityId: ids.community, gameId: ids.game,
        name: `Bloquée ${suffix}`, description: "Équipe dont la dissolution est protégée.", platform: "PC", maxMembers: 4 });
      const team = await db.communityTeam.findFirstOrThrow({ where: { communityId: ids.community, name: `Bloquée ${suffix}` } });
      await db.discordTeamSpace.create({ data: { teamId: team.id, communityId: ids.community,
        guildId: "guild-1", channelId: `chan-${suffix}`, voiceChannelId: `voice-${suffix}` } });
      return team;
    };

    it("refuse tant qu'un signalement sur un salon de l'équipe est ouvert, puis dissout après clôture", async () => {
      const team = await setupTeam("report");
      const report = await db.moderationReport.create({ data: { communityId: ids.community, guildId: "guild-1",
        channelId: "chan-report", messageId: "msg-1", authorDiscordId: "author", reporterDiscordId: "reporter",
        messageUrl: "https://discord.com/channels/guild-1/chan-report/msg-1", excerpt: "message signalé" } });

      expect(await teams.dissolveCommunityTeam(ids.leader, ids.community, team.id)).toBe("open_report_or_appeal");
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(1);

      await db.moderationReport.update({ where: { id: report.id }, data: { closedAt: new Date() } });
      expect(await teams.dissolveCommunityTeam(ids.leader, ids.community, team.id)).toBe("dissolved");
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(0);
    });

    it("refuse tant qu'une contestation Tower sur un défi de l'équipe est ouverte", async () => {
      const team = await setupTeam("appeal");
      const definition = await db.towerChallengeDefinition.create({ data: { communityId: ids.community,
        title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1 } });
      const attempt = await db.towerChallengeAttempt.create({ data: { communityId: ids.community,
        userId: ids.leader, teamId: team.id, definitionId: definition.id, requestKey: "req-appeal",
        title: "Défi", instructions: "Réaliser le défi.", rewardFloors: 1,
        assignedAt: new Date("2030-01-01T00:00:00Z"), expiresAt: new Date("2030-01-03T00:00:00Z"),
        status: "REJECTED", rejectedAt: new Date("2030-01-03T01:00:00Z") } });
      const appeal = await db.towerChallengeAppeal.create({ data: { communityId: ids.community,
        attemptId: attempt.id, authorUserId: ids.leader, reason: "Contestation du verdict.",
        dueAt: new Date("2030-01-08") } });

      expect(await teams.dissolveCommunityTeam(ids.leader, ids.community, team.id)).toBe("open_report_or_appeal");
      expect(await db.communityTeamMember.count({ where: { teamId: team.id } })).toBe(1);

      await db.towerChallengeAppeal.update({ where: { id: appeal.id }, data: { status: "UPHELD", decidedAt: new Date() } });
      expect(await teams.dissolveCommunityTeam(ids.leader, ids.community, team.id)).toBe("dissolved");
    });
  });

  it("prevents deleting a game from cascading into its community teams", async () => {
    await teams.createCommunityTeam({ userId: ids.leader, communityId: ids.community, gameId: ids.game, name: "Explorateurs", description: "Projet durable.", platform: "PC", maxMembers: 4 });

    // Le nom de la contrainte, pas le code : un RESTRICT refusé donne 23503 (P2003) jusqu'à PostgreSQL 17, 23001 à partir du 18.
    await expect(db.game.delete({ where: { id: ids.game } })).rejects.toThrow("CommunityTeam_gameId_fkey");
    await expect(db.game.count({ where: { id: ids.game } })).resolves.toBe(1);
    await expect(db.communityTeam.count({ where: { gameId: ids.game } })).resolves.toBe(1);
  });
});
