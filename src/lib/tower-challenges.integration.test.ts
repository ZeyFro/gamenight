import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TOWER_CHALLENGE_APPEAL_WINDOW_MS } from "./tower-challenge-appeal-rules";
import { TOWER_SOLO_IMPORT_PACK } from "@/lib/tower-challenge-import-packs";

const url = process.env.TEST_DATABASE_URL;
// Aucun paramètre d'URL n'est nécessaire aux tests locaux ; les refuser
// empêche notamment host/hostaddr/service de rediriger le client PostgreSQL.
const testDatabaseGuard = (value: string) => {
  const database = new URL(value);
  if ((database.protocol === "postgresql:" || database.protocol === "postgres:")
    && database.hostname === "127.0.0.1"
    && /^\/(?:gamenight_[a-zA-Z0-9_]+|tower_test)$/.test(database.pathname)
    && !database.search && !database.hash) return;
  throw new Error("Postgres de test local uniquement : 127.0.0.1, base gamenight_* ou tower_test, sans options d'URL");
};
const towerTestGuildId = "987654321098765432";
const clock = vi.hoisted(() => ({ now: new Date("2026-10-28T12:00:00Z") }));
vi.mock("@/lib/prisma", async () => {
  if (url) testDatabaseGuard(url);
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
vi.mock("node:crypto", async importOriginal => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return { ...actual, randomInt: vi.fn(() => 0) };
});
if (!url) console.warn("[tower-challenge-storage] Postgres absent : intégrations ignorées.");

describe("garde de la base d'intégration Tower", () => {
  it.each([
    "postgresql://user:pass@127.0.0.1:5432/gamenight_test",
    "postgres://user:pass@127.0.0.1:55439/gamenight_guard407",
    "postgresql://user:pass@127.0.0.1:5432/tower_test",
  ])("autorise uniquement une base jetable locale : %s", value => {
    expect(() => testDatabaseGuard(value)).not.toThrow();
  });

  it("refuse Neon même avec les anciens paramètres d'autorisation", () => {
    const host = `ep-test.${["neon", "tech"].join(".")}`;
    vi.stubEnv("TEST_DATABASE_HOST", host);
    vi.stubEnv("TEST_DATABASE_ALLOW_REMOTE", "true");
    try {
      expect(() => Reflect.apply(testDatabaseGuard, undefined, [
        `postgresql://${host}/tower_test?sslmode=require`, host, true,
      ])).toThrow();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each([
    "postgresql://remote.example/tower_test",
    "postgresql://user:pass@localhost/gamenight_test",
    "postgresql://[::1]/gamenight_test",
    "https://127.0.0.1/gamenight_test",
    "postgresql://user:pass@127.0.0.1/production",
    "postgresql://user:pass@127.0.0.1/gamenight_",
    "postgresql://user:pass@127.0.0.1/gamenight_test?host=remote.example",
    "postgresql://user:pass@127.0.0.1/gamenight_test?hostaddr=192.0.2.1",
    "postgresql://user:pass@127.0.0.1/gamenight_test?service=production",
    "postgresql://user:pass@127.0.0.1/gamenight_test?options=-csearch_path%3Dpublic",
    "postgresql://user:pass@127.0.0.1/gamenight_test#remote",
    "not-a-url",
  ])("refuse une cible ou une option non autorisée : %s", value => {
    expect(() => testDatabaseGuard(value)).toThrow();
  });
});

describe.skipIf(!url)("défis solo et votes persistants", () => {
  let db: import("@prisma/client").PrismaClient;
  let api: typeof import("./tower-challenges");
  const author = { communityId: "tower-a", userId: "tower-author" };
  const members = ["tower-author", "tower-a1", "tower-a2", "tower-a3", "tower-a4", "tower-outsider"];
  const discordMemberUserId = "tower-discord-member";
  const discordMemberDiscordId = "424242424242424242";
  const discordAdminUserId = "tower-discord-admin";
  const discordAdminDiscordId = "515151515151515151";
  const claimInput = (n = 1) => ({ ...author, requestKey: "tower-claim-key-" + String(n).padStart(8, "0") });
  const proof = async (attemptId: string) => {
    const [row] = await db.$queryRaw<{ proofCode: string | null }[]>`
      SELECT "proofCode" FROM "TowerChallengeAttempt" WHERE id = ${attemptId} AND "communityId" = 'tower-a'
    `;
    if (!row?.proofCode) throw new Error("Code TWR attendu après attribution");
    return {
      ...author, attemptId, proofText: `Voici ma réalisation. ${row.proofCode}`,
      proofChannelId: "123456789012345678", proofMessageId: "223456789012345678", publicationConsent: true,
    };
  };
  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    api = await import("./tower-challenges");
    vi.spyOn(Date, "now").mockImplementation(() => clock.now.getTime());
  });
  afterAll(async () => { await db?.$disconnect(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });
  beforeEach(async () => {
    clock.now = new Date("2026-10-28T12:00:00Z");
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_ANNOUNCE_ENABLED", "false");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    await db.notificationEvent.deleteMany({ where: { communityId: { in: ["tower-a", "tower-b"] } } });
    await db.towerSeasonVoteBallot.deleteMany({ where: { communityId: { in: ["tower-a", "tower-b"] } } });
    await db.towerSeasonVote.deleteMany({ where: { communityId: { in: ["tower-a", "tower-b"] } } });
    await db.$executeRaw`DELETE FROM "TowerChallengeAppeal" WHERE "communityId" IN ('tower-a', 'tower-b')`;
    await db.towerChallengeAttempt.deleteMany({ where: { communityId: { in: ["tower-a", "tower-b"] } } });
    await db.communityTeamMember.deleteMany({ where: { communityId: { in: ["tower-a", "tower-b"] } } });
    await db.communityTeam.deleteMany({ where: { communityId: { in: ["tower-a", "tower-b"] } } });
    await db.userGame.deleteMany({ where: { gameId: { in: ["tower-team-game", "tower-solo-game"] } } });
    await db.game.deleteMany({ where: { id: { in: ["tower-team-game", "tower-solo-game"] } } });
    await db.towerChallengeDefinition.deleteMany({ where: { communityId: { in: ["tower-a", "tower-b"] } } });
    await db.towerChallengeProgress.deleteMany({ where: { communityId: { in: ["tower-a", "tower-b"] } } });
    await db.membership.deleteMany({ where: { communityId: { in: ["tower-a", "tower-b"] } } });
    await db.community.deleteMany({ where: { id: { in: ["tower-a", "tower-b"] } } });
    await db.user.deleteMany({ where: { OR: [{ id: { in: members } }, { discordId: { in: ["333333333333333333", discordMemberDiscordId, discordAdminDiscordId] } }] } });
    await db.community.createMany({ data: ["tower-a", "tower-b"].map(id => ({
      id, slug: id, name: id, status: "ACTIVE", towerChallengesEnabled: true,
    })) });
    await db.user.createMany({ data: members.map(id => ({ id, discordId: id, discordName: id })) });
    await db.membership.createMany({ data: members.map(userId => ({
      communityId: userId === "tower-outsider" ? "tower-b" : "tower-a", userId, status: "ACTIVE",
      joinedAt: new Date("2020-01-01T00:00:00Z"), // votants : plus de 3 jours d'ancienneté (appliqué même interrupteur éteint)
    })) });
    await db.user.create({ data: { id: discordMemberUserId, discordId: discordMemberDiscordId, discordName: "Membre Discord" } });
    await db.user.create({ data: { id: discordAdminUserId, discordId: discordAdminDiscordId, discordName: "Admin Discord" } });
    await db.membership.create({ data: {
      communityId: "tower-a", userId: discordMemberUserId, status: "ACTIVE",
      joinedAt: new Date("2020-01-01T00:00:00Z"),
    } });
    // PR 1/3 (attribution liée au jeu) : un défi solo n'est proposé que pour un jeu possédé par le joueur ;
    // tous les membres de ce test possèdent le même jeu, utilisé par le défi "easy" des deux communautés.
    await db.game.create({ data: { id: "tower-solo-game", name: "Jeu de test Tower", source: "MANUAL", addedById: author.userId } });
    await db.userGame.createMany({
      data: members.map(userId => ({ userId, gameId: "tower-solo-game", owned: true, source: "PERSONAL" })),
    });
    await db.userGame.create({ data: { userId: discordMemberUserId, gameId: "tower-solo-game", owned: true, source: "PERSONAL" } });
    await db.towerChallengeDefinition.createMany({ data: ["tower-a", "tower-b"].map(communityId => ({
      id: communityId + "-easy", communityId, title: "Création libre", gameId: "tower-solo-game",
      instructions: "Réalise une création dans le jeu de ton choix.", rewardFloors: 1, active: true,
    })) });
  });
  async function claim(n = 1) {
    const result = await api.claimSoloTowerChallenge(claimInput(n));
    expect(result.status).toBe("CLAIMED");
    if (result.status !== "CLAIMED") throw new Error("Attribution attendue");
    return result.attemptId;
  }
  async function submitted(n = 1) {
    const id = await claim(n);
    expect((await api.submitTowerChallengeProof(await proof(id))).status).toBe("SUBMITTED");
    return id;
  }
  async function markRejected(attemptId: string) {
    await db.$executeRaw`
      UPDATE "TowerChallengeAttempt" SET status = 'REJECTED', "rejectedAt" = ${clock.now}
      WHERE id = ${attemptId} AND "communityId" = 'tower-a'
    `;
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const event = await db.notificationEvent.create({ data: { communityId: "tower-a", category: "ACHIEVEMENT", eventType: "TOWER_CHALLENGE_REJECTED", sourceId: attemptId } });
    await db.notificationDelivery.create({ data: { eventId: event.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND", status: "SENT", sentAt: clock.now, recipientKey: "123456789012345678", discordChannelId: "123456789012345678", discordMessageId: "223456789012345678", targetSlot: towerTestGuildId + ":TOWER:" + attemptId + ":rejection" } });
  }
  async function vote(id: string, userId: string, approve: boolean) {
    return api.voteTowerChallenge({ communityId: "tower-a", userId, attemptId: id, approve });
  }
  async function approve(id: string) {
    for (const userId of ["tower-a1", "tower-a2", "tower-a3"]) expect((await vote(id, userId, true)).status).toBe("VOTED");
  }
  const settle = (attemptId: string) => api.settleTowerChallenge({ ...author, attemptId });

  it("évite de répéter un défi déjà joué tant qu'un défi accessible reste", async () => {
    await db.towerChallengeDefinition.createMany({ data: ["tower-a-second", "tower-a-third"].map(id => ({
      id, communityId: "tower-a", title: id, gameId: "tower-solo-game", instructions: "Un autre défi.", rewardFloors: 1, active: true,
    })) });
    const ids: string[] = [];
    for (let n = 1; n <= 4; n++) {
      ids.push(await claim(n));
      if (n < 4) clock.now = new Date(clock.now.getTime() + 12 * 3600000);
    }
    const rows = await Promise.all(ids.map(id => db.towerChallengeAttempt.findUniqueOrThrow({
      where: { id }, select: { definitionId: true },
    })));
    expect(new Set(rows.slice(0, 3).map(row => row.definitionId)).size).toBe(3);
    expect(new Set(rows.slice(0, 3).map(row => row.definitionId)).has(rows[3].definitionId)).toBe(true);
  });

  it("départage à étages égaux par défis difficiles puis par premier arrivé", async () => {
    const rows = [
      // tower-a1 : 6 étages, 2 difficiles, atteint son total en dernier.
      ["rank-a1-1", "tower-a1", 3, "2026-04-03T10:00:00Z"],
      ["rank-a1-2", "tower-a1", 3, "2026-04-05T10:00:00Z"],
      // tower-a2 : 6 étages, seulement 1 difficile.
      ["rank-a2-1", "tower-a2", 3, "2026-04-02T10:00:00Z"],
      ["rank-a2-2", "tower-a2", 2, "2026-04-03T10:00:00Z"],
      ["rank-a2-3", "tower-a2", 1, "2026-04-04T10:00:00Z"],
      // tower-a3 : 6 étages, 2 difficiles, total atteint avant tower-a1.
      ["rank-a3-1", "tower-a3", 3, "2026-04-02T09:00:00Z"],
      ["rank-a3-2", "tower-a3", 3, "2026-04-04T09:00:00Z"],
    ] as const;
    await db.towerChallengeAttempt.createMany({
      data: rows.map(([id, userId, rewardFloors, rewardedAt]) => ({
        id, communityId: "tower-a", userId, definitionId: "tower-a-easy",
        requestKey: id, title: "Défi classement", instructions: "À réaliser",
        rewardFloors, assignedAt: new Date(new Date(rewardedAt).getTime() - 24 * 3600000),
        expiresAt: new Date(new Date(rewardedAt).getTime() + 24 * 3600000), status: "APPROVED" as const,
        submittedAt: new Date(rewardedAt), proofText: "Preuve",
        proofChannelId: "123456789012345678", proofMessageId: "223456789012345678",
        publicationConsent: true, rewardedAt: new Date(rewardedAt),
      })),
    });
    clock.now = new Date("2026-05-01T12:00:00Z");
    const leaderboard = await api.getTowerSeasonLeaderboard(author);
    if (leaderboard.status !== "LEADERBOARD") throw new Error("Classement attendu");
    expect(leaderboard.entries.slice(0, 3).map(entry => entry.discordId))
      .toEqual(["tower-a3", "tower-a1", "tower-a2"]);
    expect(leaderboard.entries.slice(0, 3).map(entry => entry.rewardFloors))
      .toEqual([6, 6, 6]);
  });

  it("ouvre un vote communautaire unique après la clôture du trimestre, depuis le top actif", async () => {
    await db.towerChallengeAttempt.createMany({ data: ["tower-a1", "tower-a2"].map((userId, index) => ({
      id: "season-finalist-" + index, communityId: "tower-a", userId, definitionId: "tower-a-easy",
      requestKey: "season-finalist-" + index, title: "Défi saison", instructions: "À réaliser",
      rewardFloors: index + 2, assignedAt: new Date("2026-04-02T12:00:00Z"),
      expiresAt: new Date("2026-04-04T12:00:00Z"), status: "APPROVED" as const,
      submittedAt: new Date("2026-04-03T12:00:00Z"), proofText: "Preuve", proofChannelId: "123456789012345678",
      proofMessageId: "223456789012345678", publicationConsent: true,
      rewardedAt: new Date("2026-04-03T13:00:00Z"),
    })) });
    clock.now = new Date("2026-07-01T12:00:00Z");
    expect((await api.getTowerSeasonVote(author)).status).toBe("VOTE_OPEN");
    const first = await api.getTowerSeasonVote(author);
    if (first.status !== "VOTE_OPEN") throw new Error("Scrutin attendu ouvert");
    const replay = await api.getTowerSeasonVote(author);
    expect(first).toMatchObject({ status: "VOTE_OPEN", season: { active: false }, closesAt: new Date("2026-07-03T12:00:00Z") });
    expect(replay).toMatchObject({ status: "VOTE_OPEN", voteId: first.voteId });
    expect(first.candidates.map(candidate => candidate.userId)).toEqual(["tower-a2", "tower-a1"]);
    expect(await db.towerSeasonVote.count({ where: { communityId: "tower-a" } })).toBe(1);
    expect(await api.castTowerSeasonVote({ ...author, voteId: first.voteId, candidateUserId: "tower-a2" })).toMatchObject({ status: "SEASON_VOTE_SAVED" });
    const duplicateBallots = await Promise.all([1, 2].map(() =>
      api.castTowerSeasonVote({ communityId: "tower-a", userId: "tower-a3", voteId: first.voteId, candidateUserId: "tower-a1" })));
    expect(duplicateBallots.map(result => result.status).sort()).toEqual(["SEASON_VOTE_ALREADY_CAST", "SEASON_VOTE_SAVED"]);
    expect(await api.castTowerSeasonVote({ communityId: "tower-a", userId: "tower-a2", voteId: first.voteId, candidateUserId: "tower-a2" })).toMatchObject({ status: "SEASON_VOTE_SELF" });
    clock.now = new Date("2026-07-03T13:00:00Z");
    const closed = await api.getTowerSeasonVote(author);
    if (closed.status !== "VOTE_CLOSED") throw new Error("Scrutin attendu clôturé");
    expect(closed.candidates.find(candidate => candidate.userId === "tower-a2")?.votes).toBe(1);
    expect(await db.towerSeasonVoteBallot.count({ where: { communityId: "tower-a" } })).toBe(2);
  });
  it("ouvre le vote de l’été dès le début de S3, sans intersaison", async () => {
    await db.towerChallengeAttempt.createMany({ data: ["tower-a1", "tower-a2"].map((userId, index) => ({
      id: "summer-finalist-" + index, communityId: "tower-a", userId, definitionId: "tower-a-easy",
      requestKey: "summer-finalist-" + index, title: "Défi été", instructions: "À réaliser",
      rewardFloors: index + 2, assignedAt: new Date("2026-07-02T12:00:00Z"),
      expiresAt: new Date("2026-07-04T12:00:00Z"), status: "APPROVED" as const,
      submittedAt: new Date("2026-07-03T12:00:00Z"), proofText: "Preuve",
      proofChannelId: "123456789012345678", proofMessageId: "223456789012345678",
      publicationConsent: true, rewardedAt: new Date("2026-07-03T13:00:00Z"),
    })) });
    clock.now = new Date("2026-09-01T12:00:00Z");
    const opened = await api.getTowerSeasonVote(author);
    if (opened.status !== "VOTE_OPEN") throw new Error("Scrutin de l’été attendu ouvert");
    expect(opened.season.name).toBe("Été · 2026");
    expect(opened.season.active).toBe(false);
    expect(opened.closesAt).toEqual(new Date("2026-09-03T12:00:00Z"));
    expect(opened.candidates.map(candidate => candidate.userId)).toEqual(["tower-a2", "tower-a1"]);
  });

  it("ouvre le vote de S3 2026 une fois S1 2026-2027 commencée (1er décembre), sans intersaison", async () => {
    await db.towerChallengeAttempt.createMany({ data: ["tower-a1", "tower-a2"].map((userId, index) => ({
      id: "season-boundary-" + index, communityId: "tower-a", userId, definitionId: "tower-a-easy",
      requestKey: "season-boundary-" + index, title: "Défi trimestre", instructions: "À réaliser",
      rewardFloors: index + 2, assignedAt: new Date("2026-09-02T12:00:00Z"),
      expiresAt: new Date("2026-09-04T12:00:00Z"), status: "APPROVED" as const,
      submittedAt: new Date("2026-09-03T12:00:00Z"), proofText: "Preuve",
      proofChannelId: "123456789012345678", proofMessageId: "223456789012345678",
      publicationConsent: true, rewardedAt: new Date("2026-09-03T13:00:00Z"),
    })) });
    clock.now = new Date("2027-01-01T12:00:00Z");
    const opened = await api.getTowerSeasonVote(author);
    if (opened.status !== "VOTE_OPEN") throw new Error("Scrutin du trimestre terminé attendu");
    expect(opened.season.name).toBe("S3 · 2026");
    expect(opened.season.active).toBe(false);
    expect(opened.closesAt).toEqual(new Date("2027-01-03T12:00:00Z"));

    clock.now = new Date("2027-01-02T12:00:00Z");
    const stillOpen = await api.getTowerSeasonVote(author);
    expect(stillOpen).toMatchObject({ status: "VOTE_OPEN", voteId: opened.voteId });
    clock.now = new Date("2027-01-03T12:00:00Z");
    const closed = await api.getTowerSeasonVote(author);
    expect(closed).toMatchObject({ status: "VOTE_CLOSED", voteId: opened.voteId });
  });

  it("attribue une seule fois sous doubles clics et conserve la fenêtre de 48 h", async () => {
    const results = await Promise.all([api.claimSoloTowerChallenge(claimInput()), api.claimSoloTowerChallenge(claimInput())]);
    expect(results.every(r => r.status === "CLAIMED")).toBe(true);
    expect(await db.towerChallengeAttempt.count()).toBe(1);
    const row = await db.towerChallengeAttempt.findFirstOrThrow();
    expect(row.expiresAt.getTime() - row.assignedAt.getTime()).toBe(48 * 3600000);
    expect((await api.claimSoloTowerChallenge(claimInput(2))).status).toBe("COOLDOWN");
    clock.now = new Date("2026-10-29T00:00:00Z");
    expect((await api.claimSoloTowerChallenge(claimInput(2))).status).toBe("CLAIMED");
  });
  it("expiration paresseuse : la tentative reste ASSIGNED en base ; avant l'échéance elle est active, à l'échéance exacte elle est lue comme expirée, sans changement d'état", async () => {
    const { isChallengeExpired } = await import("./tower-challenge-expiry");
    const id = await claim();
    const row = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } });
    const viewAt = async (at: Date) => {
      clock.now = at;
      const state = await api.getTowerChallengeState({ ...author, attemptId: id });
      if (state.status !== "STATE") throw new Error("État attendu");
      return state.attempts[0];
    };
    const before = await viewAt(new Date(row.expiresAt.getTime() - 1000));
    expect(before).toMatchObject({ id, status: "ASSIGNED" });
    expect(isChallengeExpired(before, clock.now)).toBe(false);
    const after = await viewAt(row.expiresAt);
    expect(after).toMatchObject({ id, status: "ASSIGNED" });
    expect(isChallengeExpired(after, clock.now)).toBe(true);
    // Aucun état écrit : la ligne est strictement inchangée après la lecture.
    expect(await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).toEqual(row);
    // Règle de 12 h inchangée : le défi expiré ne bloque pas le suivant.
    expect((await api.claimSoloTowerChallenge(claimInput(2))).status).toBe("CLAIMED");
  });
  describe("clôture anticipée du vote (proposition TOWER_VOTE_EARLY_CLOSE_ENABLED)", () => {
    const H = 3600000;
    const statusOf = async (id: string) => (await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).status;
    const cron = () => api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000));
    beforeEach(async () => {
      vi.stubEnv("TOWER_DISCORD_GUILD_ID", towerTestGuildId);
      await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    });
    afterEach(() => { vi.stubEnv("TOWER_VOTE_EARLY_CLOSE_ENABLED", ""); }); // l'interrupteur ne fuit jamais vers les tests suivants
    async function openedWithVotes(...votes: [string, boolean][]) {
      const id = await submitted();
      const openedAt = (await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).submittedAt!;
      clock.now = new Date(openedAt.getTime() + 10 * 60000);
      for (const [userId, approve] of votes) expect((await vote(id, userId, approve)).status).toBe("VOTED");
      return { id, openedAt };
    }
    it("éteint (par défaut) : un ✅ sans ❌ n'est validé qu'à l'échéance de 24 h, jamais après 1 h", async () => {
      const { id, openedAt } = await openedWithVotes(["tower-a1", true]);
      clock.now = new Date(openedAt.getTime() + 2 * H);
      expect(await cron()).toMatchObject({ failed: 0 });
      expect(await statusOf(id)).toBe("SUBMITTED");
      clock.now = new Date(openedAt.getTime() + 24 * H);
      await cron();
      expect(await statusOf(id)).toBe("APPROVED");
    });
    it("allumé : un ✅ sans ❌ est validé par le cron dès 1 h, pas avant (59 min 59 s)", async () => {
      vi.stubEnv("TOWER_VOTE_EARLY_CLOSE_ENABLED", "true");
      const { id, openedAt } = await openedWithVotes(["tower-a1", true]);
      clock.now = new Date(openedAt.getTime() + H - 1000);
      await cron();
      expect(await statusOf(id)).toBe("SUBMITTED");
      clock.now = new Date(openedAt.getTime() + H);
      await cron();
      expect(await statusOf(id)).toBe("APPROVED");
    });
    it("allumé : un seul ❌ garde le vote ouvert après 1 h ; sans quorum, rien non plus", async () => {
      vi.stubEnv("TOWER_VOTE_EARLY_CLOSE_ENABLED", "true");
      const withReject = await openedWithVotes(["tower-a1", true], ["tower-a2", false]);
      clock.now = new Date(withReject.openedAt.getTime() + 2 * H);
      await cron();
      expect(await statusOf(withReject.id)).toBe("SUBMITTED");
      const noVoter = await openedWithVotes();
      clock.now = new Date(noVoter.openedAt.getTime() + 2 * H);
      await cron();
      expect(await statusOf(noVoter.id)).toBe("SUBMITTED");
    });
  });
  it("ne propose jamais un défi impossible sur les plateformes du joueur (GAME_PLATFORMS_ENABLED)", async () => {
    await db.game.upsert({
      where: { id: "tower-plat-ps" }, update: { platforms: ["PLAYSTATION"] },
      create: { id: "tower-plat-ps", name: "Jeu PlayStation", source: "MANUAL", addedById: "tower-author", platforms: ["PLAYSTATION"] },
    });
    try {
      await db.userGame.create({ data: { userId: "tower-author", gameId: "tower-plat-ps", owned: true } });
      await db.towerChallengeDefinition.updateMany({ where: { communityId: "tower-a" }, data: { active: false } });
      await db.towerChallengeDefinition.create({ data: {
        id: "tower-a-ps", communityId: "tower-a", title: "Défi PlayStation", instructions: "À réaliser sur PlayStation.",
        rewardFloors: 1, active: true, gameId: "tower-plat-ps",
      } });
      await db.user.update({ where: { id: "tower-author" }, data: { availablePlatforms: ["XBOX", "WINDOWS"] } });
      vi.stubEnv("GAME_PLATFORMS_ENABLED", "true");
      expect((await api.claimSoloTowerChallenge(claimInput())).status).toBe("NO_CHALLENGE");
      await db.user.update({ where: { id: "tower-author" }, data: { availablePlatforms: ["PLAYSTATION"] } });
      expect((await api.claimSoloTowerChallenge(claimInput())).status).toBe("CLAIMED");
    } finally {
      vi.stubEnv("GAME_PLATFORMS_ENABLED", "false");
      await db.towerChallengeAttempt.deleteMany({ where: { communityId: "tower-a" } });
      await db.towerChallengeDefinition.deleteMany({ where: { id: "tower-a-ps" } });
      await db.game.deleteMany({ where: { id: "tower-plat-ps" } });
    }
  });
  it("flag éteint : le filtre de plateformes ne change rien", async () => {
    await db.user.update({ where: { id: "tower-author" }, data: { availablePlatforms: ["XBOX"] } });
    expect((await api.claimSoloTowerChallenge(claimInput())).status).toBe("CLAIMED");
  });
  it("accepte la photo d’écran TV annoncée sans code dans le texte, mais refuse une preuve sans code ni mention", async () => {
    const id = await claim();
    const base = await proof(id);
    expect((await api.submitTowerChallengeProof({ ...base, proofText: "Capture jointe" })).status).toBe("PROOF_CODE_REQUIRED");
    expect((await api.submitTowerChallengeProof({ ...base, proofText: "Photo TV : le code est sur l’écran" })).status).toBe("SUBMITTED");
  });
  it("§9.1 : un défi qui accepte une preuve ancienne l'indique et n'exige pas le code de preuve", async () => {
    await db.towerChallengeDefinition.update({ where: { id: "tower-a-easy" }, data: { allowsPastProof: true, category: "DECOUVERTE" } });
    try {
      const id = await claim();
      const state = await api.getTowerChallengeState({ ...author, attemptId: id });
      if (state.status !== "STATE") throw new Error("Fiche de défi attendue");
      expect(state.attempts[0]).toMatchObject({ allowsPastProof: true, category: "DECOUVERTE" });
      expect((await api.submitTowerChallengeProof({ ...(await proof(id)), proofText: "Capture de mon meilleur souvenir, prise l'an dernier." })).status).toBe("SUBMITTED");
    } finally {
      await db.towerChallengeDefinition.update({ where: { id: "tower-a-easy" }, data: { allowsPastProof: false, category: null } });
    }
  });
  it("génère et affiche le code dès l’attribution, puis l’exige dans la description de la preuve", async () => {
    const id = await claim();
    const state = await api.getTowerChallengeState({ ...author, attemptId: id });
    if (state.status !== "STATE") throw new Error("Fiche de défi attendue");
    const code = state.attempts[0]?.proofCode;
    expect(code).toMatch(/^TWR-[A-HJ-NP-Z2-9]{8}$/);
    expect(await api.submitTowerChallengeProof({ ...(await proof(id)), proofText: "Capture jointe, sans le code." })).toMatchObject({
      status: "PROOF_CODE_REQUIRED",
    });
    expect((await api.submitTowerChallengeProof(await proof(id))).status).toBe("SUBMITTED");
    const [stored] = await db.$queryRaw<{ proofCode: string }[]>`
      SELECT "proofCode" FROM "TowerChallengeAttempt" WHERE id = ${id} AND "communityId" = 'tower-a'
    `;
    expect(stored?.proofCode).toBe(code);
  });
  it("n'offre pas deux défis quand les clés concurrentes diffèrent", async () => {
    const results = await Promise.all([api.claimSoloTowerChallenge(claimInput(1)), api.claimSoloTowerChallenge(claimInput(2))]);
    expect(results.map(r => r.status).sort()).toEqual(["CLAIMED", "COOLDOWN"]);
    expect(await db.towerChallengeAttempt.count()).toBe(1);
  });
  it("fige le défi et son gain au tirage, même si le catalogue change", async () => {
    const id = await submitted();
    await db.towerChallengeDefinition.update({ where: { id: "tower-a-easy" }, data: { title: "Modifié", rewardFloors: 3 } });
    await approve(id);
    clock.now = new Date("2026-10-29T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "APPROVED", rewardFloors: 1 });
    expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).title).toBe("🎮 Lance : Jeu de test Tower — Création libre");
  });
  it("attribue un défi précis du catalogue, refuse un membre déjà occupé et journalise", async () => {
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    await db.towerChallengeDefinition.create({ data: {
      id: "tower-a-manual", communityId: "tower-a", title: "Défi ciblé", instructions: "Consigne ciblée.", rewardFloors: 2, active: true,
    } });
    const expectedExpiry = new Date(clock.now.getTime() + 48 * 3600000);
    const assign = (definitionId: string, memberId: string, requestKey: string) =>
      api.assignSoloTowerChallengeDefinition({ guildId: towerTestGuildId, definitionId, memberId, adminUserId: discordAdminDiscordId, requestKey });

    // `membre` est un snowflake Discord, distinct de l'identifiant interne User.id.
    const assigned = await assign("tower-a-manual", discordMemberDiscordId, "admin-assign-000001");
    expect(assigned).toMatchObject({ status: "ASSIGNED", replayed: false, title: "Défi ciblé", expiresAt: expectedExpiry.getTime() });
    if (assigned.status !== "ASSIGNED") throw new Error("Attribution attendue");
    const row = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: assigned.attemptId } });
    expect(row).toMatchObject({ communityId: "tower-a", userId: discordMemberUserId, definitionId: "tower-a-manual", status: "ASSIGNED", rewardFloors: 2 });
    expect(row.expiresAt).toEqual(expectedExpiry);
    expect(await db.towerChallengeProgress.findUnique({ where: { communityId_userId: { communityId: "tower-a", userId: discordMemberUserId } } })).not.toBeNull();
    expect(await db.towerChallengeProgress.findUnique({ where: { communityId_userId: { communityId: "tower-a", userId: discordMemberDiscordId } } })).toBeNull();
    expect(await db.sensitiveOperationLog.findFirst({ where: { action: "tower.admin_assign", target: discordMemberUserId } }))
      .toMatchObject({ actorId: discordAdminUserId, communityRef: "tower-a", outcome: "ok" });

    // Rejeu de la même interaction : aucune seconde tentative.
    expect(await assign("tower-a-manual", discordMemberDiscordId, "admin-assign-000001")).toMatchObject({ status: "ASSIGNED", replayed: true });
    expect(await db.towerChallengeAttempt.count({ where: { communityId: "tower-a", userId: discordMemberUserId } })).toBe(1);
    // Un autre défi est refusé tant que la tentative en cours n'est pas expirée.
    expect(await assign("tower-a-easy", discordMemberDiscordId, "admin-assign-000002")).toMatchObject({ status: "MEMBER_BUSY" });
    // Défi inconnu, membre hors communauté, snowflake sans compte GameNight.
    expect(await assign("absent", "tower-a2", "admin-assign-000003")).toMatchObject({ status: "NOT_FOUND" });
    expect(await assign("tower-a-manual", "tower-outsider", "admin-assign-000004")).toMatchObject({ status: "MEMBER_NOT_FOUND" });
    expect(await assign("tower-a-manual", "999999999999999999", "admin-assign-000005")).toMatchObject({ status: "MEMBER_NOT_FOUND" });
  });

  it("retirer-defi : clôture le défi solo en cours d'un seul joueur, sans suppression ni étage, journalise, rejouable, sans effet sur une autre communauté", async () => {
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const retire = (memberId: string, guildId = towerTestGuildId) =>
      api.retireSoloTowerChallenge({ guildId, memberId, adminUserId: discordAdminDiscordId });
    const logs = (action: string) => db.sensitiveOperationLog.count({ where: { action } });

    // Sans défi en cours : message clair, aucune écriture, aucun journal.
    expect(await retire(discordMemberDiscordId)).toEqual({ status: "NO_ACTIVE" });
    expect(await logs("tower.admin_retire")).toBe(0);

    // Deux joueurs de la communauté A ont un défi solo ; un joueur de la communauté B aussi.
    const id = await claim();
    const mine = await api.claimSoloTowerChallenge({ communityId: "tower-a", userId: "tower-a2", requestKey: "tower-claim-key-0000000a" });
    expect(mine.status).toBe("CLAIMED");
    const assignedAt = new Date(clock.now.getTime());
    await db.towerChallengeAttempt.create({ data: {
      communityId: "tower-b", userId: "tower-outsider", definitionId: "tower-b-easy", requestKey: "tower-b-key-000001",
      title: "Défi B", instructions: "Consigne.", rewardFloors: 1, assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * 3600000),
    } });

    // Joueur ciblé : défi clos (jamais supprimé), aucun étage, une ligne de journal avec la bonne action.
    expect(await retire("tower-author")).toEqual({ status: "RETIRED" });
    expect(await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "REJECTED", rewardedAt: null });
    const closed = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } });
    expect(closed.rejectedAt).not.toBeNull();
    expect(closed.archivedAt).not.toBeNull();
    expect(await db.towerChallengeProgress.findUnique({ where: { communityId_userId: { communityId: "tower-a", userId: "tower-author" } } }))
      .toMatchObject({ floorsClimbed: BigInt(0) });
    expect(await logs("tower.admin_retire")).toBe(1);
    expect(await db.sensitiveOperationLog.findFirst({ where: { action: "tower.admin_retire" } }))
      .toMatchObject({ actorId: discordAdminUserId, communityRef: "tower-a", target: "tower-author", outcome: "ok" });
    // Aucune notification n'est enfilée par le retrait.
    expect(await db.notificationEvent.count({ where: { communityId: "tower-a" } })).toBe(0);

    // Rejeu : aucune écriture de plus. Autres joueurs et autre communauté intacts.
    expect(await retire("tower-author")).toEqual({ status: "NO_ACTIVE" });
    expect(await logs("tower.admin_retire")).toBe(1);
    expect(await db.towerChallengeAttempt.findFirstOrThrow({ where: { communityId: "tower-a", userId: "tower-a2" } })).toMatchObject({ status: "ASSIGNED", archivedAt: null });
    // Joueur de la communauté B visé depuis le serveur de la communauté A : refusé, rien n'est touché.
    expect(await retire("tower-outsider")).toEqual({ status: "NO_ACTIVE" });
    expect(await db.towerChallengeAttempt.findFirstOrThrow({ where: { communityId: "tower-b", userId: "tower-outsider" } })).toMatchObject({ status: "ASSIGNED", archivedAt: null });
    // Serveur inconnu, snowflake sans compte.
    expect(await retire("tower-a2", "111111111111111111")).toEqual({ status: "UNAVAILABLE" });
    expect(await retire("999999999999999999")).toEqual({ status: "MEMBER_NOT_FOUND" });
    expect(await logs("tower.admin_retire")).toBe(1);
  });

  it("permet une preuve sans consentement au partage général", async () => {
    const id = await claim();
    expect(await api.submitTowerChallengeProof({ ...(await proof(id)), publicationConsent: false })).toMatchObject({ status: "SUBMITTED", replayed: false });
    expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).publicationConsent).toBe(false);
  });
  it("refuse la preuve à 48 h exactement", async () => {
    const id = await claim();
    clock.now = new Date("2026-10-30T12:00:00Z");
    expect((await api.submitTowerChallengeProof(await proof(id))).status).toBe("EXPIRED");
    expect(await db.towerChallengeVote.count()).toBe(0);
  });
  it("un dépôt rejoué ne change ni la preuve ni la fermeture du vote", async () => {
    const id = await submitted();
    clock.now = new Date("2026-10-28T13:00:00Z");
    expect(await api.submitTowerChallengeProof(await proof(id))).toMatchObject({ status: "SUBMITTED", replayed: true });
    expect((await api.submitTowerChallengeProof({ ...(await proof(id)), proofText: "Autre preuve" })).status).toBe("CONFLICT");
    expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).submittedAt?.toISOString()).toBe("2026-10-28T12:00:00.000Z");
  });
  it("interdit le vote pour soi, les doublons et les votes tardifs", async () => {
    const id = await submitted();
    expect((await vote(id, "tower-author", true)).status).toBe("SELF_VOTE");
    const responses = await Promise.all([vote(id, "tower-a1", true), vote(id, "tower-a1", true)]);
    expect(responses.every(r => r.status === "VOTED")).toBe(true);
    expect(await db.towerChallengeVote.count()).toBe(1);
    expect((await vote(id, "tower-a1", false)).status).toBe("ALREADY_VOTED");
    expect((await vote(id, "tower-a2", true)).status).toBe("VOTED");
    expect((await vote(id, "tower-a3", true)).status).toBe("VOTED");
    // Quorum atteint : aucune prolongation, le vote ferme à 24 h exactement.
    clock.now = new Date("2026-10-29T12:00:00Z");
    expect((await vote(id, "tower-a4", true)).status).toBe("CLOSED");
    expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).voteExtendedAt).toBeNull();
  });
  it("limite la contestation à l’auteur, impose un motif et conserve une seule demande", async () => {
    const id = await submitted();
    await markRejected(id);
    const resultAnnouncedAt = clock.now;
    expect(await api.submitTowerChallengeAppeal({ ...author, attemptId: id, reason: "   " })).toMatchObject({ status: "INVALID" });
    expect(await api.submitTowerChallengeAppeal({ communityId: "tower-a", userId: "tower-a1", attemptId: id, reason: "Je conteste." }))
      .toMatchObject({ status: "UNAVAILABLE" });
    const appealable = await api.getTowerChallengeAppealableAttempts(author);
    expect(appealable.status === "APPEALABLE_ATTEMPTS" && appealable.attempts.map(attempt => attempt.id)).toContain(id);
    clock.now = new Date(resultAnnouncedAt.getTime() + TOWER_CHALLENGE_APPEAL_WINDOW_MS - 1);
    expect(await api.getTowerChallengeAppealableAttempts(author)).toMatchObject({ status: "APPEALABLE_ATTEMPTS", attempts: [{ id }] });
    clock.now = new Date(resultAnnouncedAt.getTime() + TOWER_CHALLENGE_APPEAL_WINDOW_MS);
    expect(await api.submitTowerChallengeAppeal({ ...author, attemptId: id, reason: "À la limite exacte." }))
      .toMatchObject({ status: "WINDOW_CLOSED" });
    expect(await api.getTowerChallengeAppealableAttempts(author)).toMatchObject({ status: "APPEALABLE_ATTEMPTS", attempts: [] });
    clock.now = resultAnnouncedAt;
    expect(await api.submitTowerChallengeAppeal({ ...author, attemptId: id, reason: "Le contexte de la capture n’a pas été pris en compte." }))
      .toMatchObject({ status: "APPEAL_SUBMITTED" });
    expect(await api.submitTowerChallengeAppeal({ ...author, attemptId: id, reason: "Une deuxième demande." }))
      .toMatchObject({ status: "ALREADY_APPEALED" });
    const [appeal] = await db.$queryRaw<{ authorUserId: string; status: string; dueAt: Date }[]>`
      SELECT "authorUserId", status, "dueAt" FROM "TowerChallengeAppeal"
      WHERE "communityId" = 'tower-a' AND "attemptId" = ${id}
    `;
    expect(appeal).toMatchObject({ authorUserId: author.userId, status: "OPEN", dueAt: new Date("2026-10-30T12:00:00.000Z") });
    expect(await api.submitTowerChallengeAppeal({ ...author, attemptId: id, reason: "Après le délai." }))
      .toMatchObject({ status: "ALREADY_APPEALED" });
  });
  it("enfile le refus une seule fois et attend sa livraison avant d'ouvrir la contestation", async () => {
    vi.stubEnv("TOWER_DISCORD_ANNOUNCE_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", towerTestGuildId);
    vi.stubEnv("TOWER_DISCORD_CHANNEL_ID", "123456789012345678");
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const id = await submitted();
    for (const voter of ["tower-a1", "tower-a2", "tower-a3"]) await vote(id, voter, false);
    clock.now = new Date(clock.now.getTime() + 24 * 3600000);
    expect(await settle(id)).toMatchObject({ status: "REJECTED" });
    expect(await settle(id)).toMatchObject({ status: "REJECTED" });
    expect(await db.notificationEvent.count({ where: { sourceId: id, eventType: "TOWER_CHALLENGE_REJECTED" } })).toBe(1);
    expect(await api.submitTowerChallengeAppeal({ ...author, attemptId: id, reason: "Réexamen demandé." })).toMatchObject({ status: "AWAITING_ANNOUNCEMENT" });
    const event = await db.notificationEvent.findFirstOrThrow({ where: { sourceId: id, eventType: "TOWER_CHALLENGE_REJECTED" } });
    const delivery = await db.notificationDelivery.findFirstOrThrow({ where: { eventId: event.id } });
    expect(delivery.status).toBe("PENDING");
    await db.notificationDelivery.update({ where: { id: delivery.id }, data: { status: "SENT", sentAt: clock.now, discordChannelId: "123456789012345678", discordMessageId: "223456789012345678" } });
    expect(await api.submitTowerChallengeAppeal({ ...author, attemptId: id, reason: "Réexamen demandé." })).toMatchObject({ status: "APPEAL_SUBMITTED" });
  });
  it("reprend un refus décidé pendant que les annonces étaient désactivées", async () => {
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", towerTestGuildId);
    vi.stubEnv("TOWER_DISCORD_CHANNEL_ID", "123456789012345678");
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const id = await submitted();
    for (const voter of ["tower-a1", "tower-a2", "tower-a3"]) await vote(id, voter, false);
    clock.now = new Date(clock.now.getTime() + 24 * 3600000);
    expect(await settle(id)).toMatchObject({ status: "REJECTED" });
    const event = await db.notificationEvent.findFirstOrThrow({ where: { sourceId: id, eventType: "TOWER_CHALLENGE_REJECTED" } });
    expect(await db.notificationDelivery.count({ where: { eventId: event.id } })).toBe(0);
    vi.stubEnv("TOWER_DISCORD_ANNOUNCE_ENABLED", "true");
    expect(await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000))).toMatchObject({ announcementsQueued: 1 });
    expect(await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000))).toMatchObject({ announcementsQueued: 0 });
    expect(await db.notificationDelivery.count({ where: { eventId: event.id } })).toBe(1);
  });
  it("interdit au propriétaire auteur de choisir l’arbitre de sa contestation", async () => {
    const attemptId = await submitted(); await markRejected(attemptId);
    await db.membership.update({ where: { communityId_userId: author }, data: { role: "OWNER" } });
    expect(await api.configureTowerChallengeArbiter({ ...author, arbiterUserId: "tower-a2" })).toEqual({status: "ARBITER_CONFIGURED"});
    expect((await api.submitTowerChallengeAppeal({ ...author, attemptId, reason: "Réexamen" })).status).toBe("APPEAL_SUBMITTED");
    const [appeal] = await db.$queryRaw<{ id: string }[]>`SELECT id FROM "TowerChallengeAppeal" WHERE "attemptId" = ${attemptId}`;
    expect(await api.appointTowerChallengeArbiter({ ...author, appealId: appeal.id, arbiterUserId: "tower-a2" })).toEqual({ status: "FORBIDDEN" });
  });
  it("réserve un auteur staff à l’arbitre nommé et rend une décision une seule fois", async () => {
    const id = await submitted();
    await markRejected(id);
    await db.membership.update({ where: { communityId_userId: author }, data: { role: "ADMIN" } });
    await db.membership.update({ where: { communityId_userId: { communityId: "tower-a", userId: "tower-a1" } }, data: { role: "OWNER" } });
    expect(await api.configureTowerChallengeArbiter({ communityId: "tower-a", userId: "tower-a1", arbiterUserId: "tower-a2" })).toEqual({status: "ARBITER_CONFIGURED"});
    const appeal = await api.submitTowerChallengeAppeal({ ...author, attemptId: id, reason: "Réexamen indépendant demandé." });
    expect(appeal.status).toBe("APPEAL_SUBMITTED");
    const queue = await api.getTowerChallengeStaffQueue({ communityId: "tower-a", userId: "tower-a1" });
    expect(queue).toMatchObject({ status: "STAFF_QUEUE", isStaff: true });
    if (queue.status !== "STAFF_QUEUE") throw new Error("File staff attendue");
    expect(queue.appeals).toHaveLength(0);
    const [opened] = await db.$queryRaw<{id: string}[]>`SELECT id FROM "TowerChallengeAppeal" WHERE "attemptId"=${id}`;
    const appealId = opened?.id;
    if (!appealId) throw new Error("Contestation ouverte attendue");
    expect(await api.getTowerChallengeArbiterCandidates({ communityId: "tower-a", userId: "tower-a1", appealId })).toEqual({status: "FORBIDDEN"});
    expect(await api.appointTowerChallengeArbiter({ communityId: "tower-a", userId: "tower-a1", appealId, arbiterUserId: "tower-a3" })).toEqual({status: "FORBIDDEN"});
    expect(await api.decideTowerChallengeAppeal({ communityId: "tower-a", userId: "tower-a1", appealId, decision: "OVERTURNED", decisionReason: "Je suis le propriétaire." }))
      .toMatchObject({ status: "FORBIDDEN" });
    expect(await api.decideTowerChallengeAppeal({ communityId: "tower-b", userId: "tower-outsider", appealId, decision: "OVERTURNED", decisionReason: "Autre communauté." }))
      .toMatchObject({ status: "UNAVAILABLE" });
    const decisions = await Promise.all([1, 2].map(() => api.decideTowerChallengeAppeal({
      communityId: "tower-a", userId: "tower-a2", appealId, decision: "OVERTURNED", decisionReason: "Arbitrage indépendant." })));
    expect(decisions.map(result => result.status).sort()).toEqual(["ALREADY_DECIDED", "APPEAL_OVERTURNED"]);
    const [attempt] = await db.$queryRaw<{ status: string; rewardedAt: Date | null }[]>`
      SELECT status, "rewardedAt" FROM "TowerChallengeAttempt" WHERE id = ${id} AND "communityId" = 'tower-a'
    `;
    const [record] = await db.$queryRaw<{ status: string; reviewerUserId: string; decisionReason: string }[]>`
      SELECT status, "reviewerUserId", "decisionReason" FROM "TowerChallengeAppeal" WHERE id = ${appealId} AND "communityId" = 'tower-a'
    `;
    expect(attempt?.status).toBe("APPROVED");
    expect(attempt?.rewardedAt).toEqual(clock.now);
    expect(record).toMatchObject({ status: "OVERTURNED", reviewerUserId: "tower-a2", decisionReason: "Arbitrage indépendant." });
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).floorsClimbed).toBe(BigInt(1));
  });
  it("montre au joueur sa contestation en cours, puis la décision et son motif (#1217)", async () => {
    const attemptId = await submitted(); await markRejected(attemptId);
    await db.membership.update({ where: { communityId_userId: { communityId: "tower-a", userId: "tower-a1" } }, data: { role: "ADMIN" } });
    await api.submitTowerChallengeAppeal({ ...author, attemptId, reason: "Réexamen" });
    const open = await api.getTowerChallengeOwnAppeals(author);
    expect(open).toMatchObject({ status: "OWN_APPEALS", appeals: [{ status: "OPEN", decisionReason: null }] });
    if (open.status !== "OWN_APPEALS") throw new Error("Contestations attendues");
    expect(await api.decideTowerChallengeAppeal({ communityId: "tower-a", userId: "tower-a1", appealId: open.appeals[0].id, decision: "UPHELD", decisionReason: "Capture illisible" }))
      .toEqual({ status: "APPEAL_UPHELD" });
    expect(await api.getTowerChallengeOwnAppeals(author)).toMatchObject({ appeals: [{ status: "UPHELD", decisionReason: "Capture illisible" }] });
    expect(await api.getTowerChallengeOwnAppeals({ communityId: "tower-a", userId: "tower-a1" })).toMatchObject({ appeals: [] });
    clock.now = new Date(clock.now.getTime() + 15 * 86_400_000);
    expect(await api.getTowerChallengeOwnAppeals(author)).toMatchObject({ appeals: [] });
  });
  it("journalise la configuration, refuse les membres et isole les communautés", async () => {
    await db.membership.update({where:{communityId_userId:author},data:{role:"OWNER"}});
    expect(await api.configureTowerChallengeArbiter({...author,userId:"tower-a1",arbiterUserId:"tower-a2"})).toEqual({status:"FORBIDDEN"});
    expect(await api.configureTowerChallengeArbiter({...author,arbiterUserId:author.userId})).toEqual({status:"ARBITER_INELIGIBLE"});
    expect(await api.configureTowerChallengeArbiter({...author,arbiterUserId:"tower-outsider"})).toEqual({status:"ARBITER_INELIGIBLE"});
    expect(await api.configureTowerChallengeArbiter({...author,arbiterUserId:"tower-a2"})).toEqual({status:"ARBITER_CONFIGURED"});
    expect(await api.configureTowerChallengeArbiter({...author,arbiterUserId:"tower-a2"})).toEqual({status:"UNCHANGED"});
    expect(await api.configureTowerChallengeArbiter({...author,arbiterUserId:"tower-a3"})).toEqual({status:"ARBITER_CONFIGURED"});
    const records=await db.towerArbiterConfigurationChange.findMany({where:{communityId:author.communityId},orderBy:{id:"asc"}});
    expect(records.map(r=>[r.previousArbiterUserId,r.arbiterUserId,r.changedByUserId])).toEqual([[null,"tower-a2",author.userId],["tower-a2","tower-a3",author.userId]]);
    expect(await db.towerArbiterConfigurationChange.count({where:{communityId:"tower-b"}})).toBe(0);
  });
  it("gèle l’arbitre même pendant une contestation ordinaire invisible au propriétaire", async () => {
    await db.membership.update({where:{communityId_userId:{communityId:"tower-a",userId:"tower-a1"}},data:{role:"OWNER"}});
    const owner={communityId:"tower-a",userId:"tower-a1"};
    await api.configureTowerChallengeArbiter({...owner,arbiterUserId:"tower-a2"});
    const attemptId=await submitted();await vote(attemptId,"tower-a1",false);await markRejected(attemptId);
    await api.submitTowerChallengeAppeal({...author,attemptId,reason:"Réexamen"});
    const queue = await api.getTowerChallengeStaffQueue(owner);
    expect(queue.status === "STAFF_QUEUE" ? queue.appeals : []).toHaveLength(0);
    expect(await api.configureTowerChallengeArbiter({...owner,arbiterUserId:"tower-a3"})).toEqual({status:"CONFIGURATION_LOCKED"});
    expect(await db.towerArbiterConfigurationChange.count({where:{communityId:"tower-a"}})).toBe(1);
  });
  it("conserve l’arbitre du propriétaire après rétrogradation et refuse un arbitre devenu staff", async () => {
    const attemptId=await submitted();await markRejected(attemptId);
    await db.membership.update({where:{communityId_userId:author},data:{role:"OWNER"}});
    await api.configureTowerChallengeArbiter({...author,arbiterUserId:"tower-a2"});
    await api.submitTowerChallengeAppeal({...author,attemptId,reason:"Réexamen"});
    const [appeal]=await db.$queryRaw<{id:string}[]>`SELECT id FROM "TowerChallengeAppeal" WHERE "attemptId"=${attemptId}`;
    await db.membership.update({where:{communityId_userId:author},data:{role:"MEMBER"}});
    await db.membership.update({where:{communityId_userId:{communityId:"tower-a",userId:"tower-a1"}},data:{role:"ADMIN"}});
    const input={communityId:"tower-a",appealId:appeal.id,decision:"UPHELD",decisionReason:"Décision"};
    expect(await api.decideTowerChallengeAppeal({...input,userId:"tower-a1"})).toEqual({status:"FORBIDDEN"});
    const queue=await api.getTowerChallengeStaffQueue({communityId:"tower-a",userId:"tower-a1"});
    expect(queue.status==="STAFF_QUEUE"?queue.appeals:[]).toHaveLength(0);
    await db.membership.update({where:{communityId_userId:{communityId:"tower-a",userId:"tower-a2"}},data:{role:"ADMIN"}});
    expect(await api.decideTowerChallengeAppeal({...input,userId:"tower-a2"})).toEqual({status:"FORBIDDEN"});
  });
  it("sérialise ouverture et configuration concurrentes sans changer l’arbitre après ouverture", async () => {
    const attemptId=await submitted();await markRejected(attemptId);
    await db.membership.update({where:{communityId_userId:author},data:{role:"OWNER"}});
    await api.configureTowerChallengeArbiter({...author,arbiterUserId:"tower-a2"});
    const results=await Promise.all([api.submitTowerChallengeAppeal({...author,attemptId,reason:"Réexamen"}),api.configureTowerChallengeArbiter({...author,arbiterUserId:"tower-a3"})]);
    expect(results[0].status).toBe("APPEAL_SUBMITTED");
    expect(["ARBITER_CONFIGURED","CONFIGURATION_LOCKED"]).toContain(results[1].status);
    const [appeal]=await db.$queryRaw<{arbiterUserId:string}[]>`SELECT "arbiterUserId" FROM "TowerChallengeAppeal" WHERE "attemptId"=${attemptId}`;
    const config=await api.getTowerChallengeArbiterConfiguration(author);
    expect(config.status).toBe("ARBITER_CONFIGURATION");
    if(config.status!=="ARBITER_CONFIGURATION")throw Error("Configuration attendue");
    expect(appeal.arbiterUserId).toBe(config.arbiterUserId);expect(config.locked).toBe(true);
  });
  it("refuse un propriétaire sans arbitre préalable et les motifs dépassant 1000 caractères", async () => {
    const attemptId=await submitted();await markRejected(attemptId);
    await db.membership.update({where:{communityId_userId:author},data:{role:"OWNER"}});
    expect(await api.submitTowerChallengeAppeal({...author,attemptId,reason:"Réexamen"})).toEqual({status:"ARBITER_NOT_CONFIGURED"});
    expect(await api.submitTowerChallengeAppeal({...author,attemptId,reason:"x".repeat(1001)})).toEqual({status:"INVALID"});
    expect(await api.decideTowerChallengeAppeal({...author,appealId:"absent",decision:"UPHELD",decisionReason:"x".repeat(1001)})).toEqual({status:"INVALID"});
  });
  it.each(["REMOVED","ADMIN","VOTED","PARTICIPANT"])("conserve le dossier sans décision si l’arbitre devient inéligible : %s", async kind => {
    const attemptId=await submitted();
    await db.membership.update({where:{communityId_userId:author},data:{role:"OWNER"}});
    await api.configureTowerChallengeArbiter({...author,arbiterUserId:"tower-a2"});
    if(kind==="REMOVED")await db.membership.update({where:{communityId_userId:{communityId:"tower-a",userId:"tower-a2"}},data:{status:"REMOVED"}});
    if(kind==="ADMIN")await db.membership.update({where:{communityId_userId:{communityId:"tower-a",userId:"tower-a2"}},data:{role:"ADMIN"}});
    if(kind==="VOTED")expect((await vote(attemptId,"tower-a2",false)).status).toBe("VOTED");
    if(kind==="PARTICIPANT")await db.towerChallengeAttemptParticipant.create({data:{communityId:"tower-a",attemptId,userId:"tower-a2"}});
    await markRejected(attemptId);
    expect(await api.submitTowerChallengeAppeal({...author,attemptId,reason:"Réexamen"})).toEqual({status:"APPEAL_SUBMITTED"});
    const appeal=await db.towerChallengeAppeal.findFirstOrThrow({where:{communityId:"tower-a"}});
    expect(appeal).toMatchObject({status:"OPEN",arbiterUserId:"tower-a2"});
    const decision=await api.decideTowerChallengeAppeal({communityId:"tower-a",userId:"tower-a2",appealId:appeal.id,decision:"UPHELD",decisionReason:"Décision"});
    expect(["FORBIDDEN","UNAVAILABLE"]).toContain(decision.status);
    expect((await db.towerChallengeAppeal.findUniqueOrThrow({where:{id:appeal.id}})).status).toBe("OPEN");
  });
  it("refuse une nomination héritée sans configuration préalable", async () => {
    const attemptId=await submitted();await markRejected(attemptId);
    await db.membership.update({where:{communityId_userId:author},data:{role:"OWNER"}});
    await db.$executeRaw`INSERT INTO "TowerChallengeAppeal" (id,"communityId","attemptId","authorUserId",reason,"dueAt","arbiterUserId") VALUES ('legacy-arbiter','tower-a',${attemptId},${author.userId},'Réexamen',${clock.now},'tower-a2')`;
    expect(await api.decideTowerChallengeAppeal({communityId:"tower-a",userId:"tower-a2",appealId:"legacy-arbiter",decision:"UPHELD",decisionReason:"Décision"})).toEqual({status:"FORBIDDEN"});
  });
  it("journalise les changements concurrents dans un ordre cohérent", async () => {
    await db.membership.update({where:{communityId_userId:author},data:{role:"OWNER"}});
    await Promise.all(["tower-a2","tower-a3"].map(arbiterUserId=>api.configureTowerChallengeArbiter({...author,arbiterUserId})));
    const rows=await db.towerArbiterConfigurationChange.findMany({where:{communityId:"tower-a"},orderBy:{id:"asc"}});
    expect(rows).toHaveLength(2);expect(rows[0].previousArbiterUserId).toBe(null);expect(rows[1].previousArbiterUserId).toBe(rows[0].arbiterUserId);
  });
  it("laisse la contestation ouverte si l’auteur a atteint son plafond quotidien", async () => {
    const id = await submitted();
    await markRejected(id);
    await db.membership.update({ where: { communityId_userId: { communityId: "tower-a", userId: "tower-a1" } }, data: { role: "ADMIN" } });
    await db.towerChallengeAttempt.createMany({ data: [1, 2].map(index => ({
      id: "appeal-cap-" + index, communityId: "tower-a", userId: "tower-author", definitionId: "tower-a-easy",
      requestKey: "appeal-cap-0000000" + index, title: "Réussite déjà créditée", instructions: "Déjà terminée.",
      rewardFloors: 1, assignedAt: clock.now, expiresAt: new Date(clock.now.getTime() + 48 * 3600000),
      status: "APPROVED" as const, rewardedAt: clock.now,
    })) });
    await api.submitTowerChallengeAppeal({ ...author, attemptId: id, reason: "Je demande un réexamen." });
    const [record] = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM "TowerChallengeAppeal" WHERE "communityId" = 'tower-a' AND "attemptId" = ${id}
    `;
    if (!record) throw new Error("Contestation créée attendue");
    expect(await api.decideTowerChallengeAppeal({ communityId: "tower-a", userId: "tower-a1", appealId: record.id,
      decision: "OVERTURNED", decisionReason: "La preuve est valide." })).toMatchObject({ status: "DAILY_LIMIT" });
    expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).status).toBe("REJECTED");
    const [appeal] = await db.$queryRaw<{ status: string }[]>`
      SELECT status FROM "TowerChallengeAppeal" WHERE id = ${record.id} AND "communityId" = 'tower-a'
    `;
    expect(appeal?.status).toBe("OPEN");
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).floorsClimbed).toBe(BigInt(0));
  });
  it("une clôture concurrente récompense une seule fois", async () => {
    const id = await submitted();
    expect((await vote(id, "tower-a1", true)).status).toBe("VOTED");
    expect((await vote(id, "tower-a2", true)).status).toBe("VOTED");
    expect((await vote(id, "tower-a3", false)).status).toBe("VOTED");
    expect((await settle(id)).status).toBe("OPEN");
    clock.now = new Date("2026-10-29T12:00:00Z");
    const results = await Promise.all([settle(id), settle(id)]);
    expect(results.every(r => r.status === "APPROVED")).toBe(true);
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).floorsClimbed).toBe(BigInt(1));
    expect(await db.towerChallengeAttempt.count({ where: { rewardedAt: { not: null } } })).toBe(1);
  });
  /** Serveur Tower relié, équipe de 2 membres et défi d'équipe actif (mise en place commune aux tests de l'executor). */
  async function seedTowerTeamForExecutor() {
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", towerTestGuildId);
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId, communityTeamsEnabled: true } });
    const game = await db.game.create({ data: { id: "tower-team-game", name: "Tower Team Game", source: "MANUAL", addedById: "tower-author" } });
    const team = await db.communityTeam.create({ data: {
      id: "tower-team-a", communityId: "tower-a", gameId: game.id, createdById: "tower-author",
      name: "Les grimpeurs", description: "Défis partagés", platform: "PC", maxMembers: 5,
    } });
    await db.communityTeamMember.createMany({ data: ["tower-author", "tower-a1"].map(userId => ({
      communityId: "tower-a", teamId: team.id, userId,
    })) });
    // PR 1/3 : un défi d'équipe n'est attribué que pour un jeu possédé par au moins 2 membres actifs de l'équipe.
    await db.userGame.createMany({ data: ["tower-author", "tower-a1"].map(userId => ({ userId, gameId: game.id, owned: true, source: "PERSONAL" })) });
    await db.towerChallengeDefinition.create({ data: {
      id: "tower-a-team", communityId: "tower-a", mode: "TEAM", title: "Le défi collectif", gameId: game.id,
      instructions: "Jouez ensemble.", rewardFloors: 2, active: true,
    } });
    return team;
  }
  it("l'executor n'attribue le défi d'équipe qu'à partir de 18:00 Paris, une seule fois par jour de Paris", async () => {
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "true");
    const team = await seedTowerTeamForExecutor();
    const attempts = () => db.towerChallengeAttempt.count({ where: { teamId: team.id } });
    const settleAt = async (iso: string) => {
      clock.now = new Date(iso);
      return api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000));
    };
    // 29 octobre 2026 : CET, 18:00 Paris = 17:00 UTC.
    expect(await settleAt("2026-10-29T00:00:00Z")).toMatchObject({ failed: 0 });
    expect(await settleAt("2026-10-29T16:59:59Z")).toMatchObject({ failed: 0 });
    expect(await attempts()).toBe(0);
    expect(await settleAt("2026-10-29T17:00:00Z")).toMatchObject({ failed: 0 });
    expect(await attempts()).toBe(1);
    // Rejeu tardif le même jour de Paris (jusqu'à minuit) : aucun second défi.
    expect(await settleAt("2026-10-29T22:59:59Z")).toMatchObject({ failed: 0 });
    expect(await attempts()).toBe(1);
  });
  it("interrupteur TOWER_TEAM_DAILY_ENABLED éteint : l'executor n'attribue AUCUN défi d'équipe, à 18:00 comme après, sans erreur", async () => {
    for (const value of ["false", ""]) {
      vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", value);
      const team = await seedTowerTeamForExecutor();
      const attempts = () => db.towerChallengeAttempt.count({ where: { teamId: team.id } });
      for (const iso of ["2026-10-29T17:00:00Z", "2026-10-29T20:00:00Z", "2026-10-30T17:00:00Z"]) {
        clock.now = new Date(iso);
        expect(await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000))).toMatchObject({ failed: 0 });
        expect(await attempts()).toBe(0);
      }
      await db.towerChallengeDefinition.deleteMany({ where: { id: "tower-a-team" } });
      await db.communityTeam.deleteMany({ where: { id: team.id } });
      await db.game.deleteMany({ where: { id: "tower-team-game" } });
    }
  });
  it("interrupteur éteint : un défi déjà attribué n'est pas touché, et l'attribution ne reprend qu'une fois l'interrupteur rallumé (une seule fois par jour de Paris)", async () => {
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "true");
    const team = await seedTowerTeamForExecutor();
    const attempts = () => db.towerChallengeAttempt.findMany({ where: { teamId: team.id }, orderBy: { assignedAt: "asc" } });
    clock.now = new Date("2026-10-29T17:00:00Z");
    expect(await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000))).toMatchObject({ failed: 0 });
    const [assigned] = await attempts();
    expect(assigned).toBeDefined();
    // Éteint : le lendemain à 18:00, rien de nouveau ; le défi du jour précédent est strictement inchangé.
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "false");
    clock.now = new Date("2026-10-30T17:00:00Z");
    expect(await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000))).toMatchObject({ failed: 0 });
    const afterOff = await attempts();
    expect(afterOff).toHaveLength(1);
    expect(afterOff[0]).toEqual(assigned);
    // Rallumé : comportement actuel, une attribution pour le jour de Paris en cours, puis aucun doublon.
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "true");
    expect(await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000))).toMatchObject({ failed: 0 });
    expect(await attempts()).toHaveLength(2);
    expect(await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000))).toMatchObject({ failed: 0 });
    expect(await attempts()).toHaveLength(2);
  });
  it("bouton Discord : interrupteur éteint = aucun nouveau défi d'équipe (DISABLED), un défi déjà attribué reste consultable, rallumé = attribution", async () => {
    const team = await seedTowerTeamForExecutor();
    const input = { communityId: "tower-a", userId: "tower-author", teamId: team.id };
    clock.now = new Date("2026-10-29T17:00:00Z");
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "false");
    expect(await api.getTeamDailyTowerChallenge(input)).toEqual({ status: "DISABLED" });
    expect(await db.towerChallengeAttempt.count({ where: { teamId: team.id } })).toBe(0);
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "true");
    expect((await api.getTeamDailyTowerChallenge(input)).status).toBe("TEAM_CHALLENGE");
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "false");
    expect((await api.getTeamDailyTowerChallenge(input)).status).toBe("TEAM_CHALLENGE");
    expect(await db.towerChallengeAttempt.count({ where: { teamId: team.id } })).toBe(1);
  });
  it("interrupteur allumé mais défis Tower éteints : aucune attribution d'équipe (garde TOWER_CHALLENGES_ENABLED conservée)", async () => {
    vi.stubEnv("TOWER_TEAM_DAILY_ENABLED", "true");
    const team = await seedTowerTeamForExecutor();
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "false");
    clock.now = new Date("2026-10-29T17:00:00Z");
    await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000));
    expect(await db.towerChallengeAttempt.count({ where: { teamId: team.id } })).toBe(0);
  });
  it("#1192 : le défi de famille n’est jamais le défi solo de son responsable, qui peut toujours tirer le sien", async () => {
    const team = await seedTowerTeamForExecutor();
    clock.now = new Date("2026-10-29T17:00:00Z");
    const daily = await api.getTeamDailyTowerChallenge({ ...author, teamId: team.id });
    if (daily.status !== "TEAM_CHALLENGE") throw new Error("Défi de famille attendu");
    expect(await db.towerChallengeAttempt.count({ where: { teamId: team.id, userId: author.userId } })).toBe(1);
    expect(await api.getTowerChallengeState(author)).toMatchObject({ status: "STATE", attempts: [] });
    const { drawSoloTowerChallenge } = await import("./tower-solo-draw");
    const draw = await drawSoloTowerChallenge({ ...claimInput(), refuseIfInProgress: true });
    expect(draw.status).toBe("CLAIMED");
  });
  it("attribue un seul défi quotidien par équipe et crédite ses participants sous le quota solo/équipe partagé", async () => {
    await db.community.update({ where: { id: "tower-a" }, data: { communityTeamsEnabled: true } });
    const game = await db.game.create({ data: { id: "tower-team-game", name: "Tower Team Game", source: "MANUAL", addedById: "tower-author" } });
    const team = await db.communityTeam.create({ data: {
      id: "tower-team-a", communityId: "tower-a", gameId: game.id, createdById: "tower-author",
      name: "Les grimpeurs", description: "Défis partagés", platform: "PC", maxMembers: 5,
    } });
    await db.communityTeamMember.createMany({ data: ["tower-author", "tower-a1"].map(userId => ({
      communityId: "tower-a", teamId: team.id, userId,
    })) });
    await db.userGame.createMany({ data: ["tower-author", "tower-a1"].map(userId => ({ userId, gameId: game.id, owned: true, source: "PERSONAL" })) });
    await db.towerChallengeDefinition.create({ data: {
      id: "tower-a-team", communityId: "tower-a", mode: "TEAM", title: "Le défi collectif", gameId: game.id,
      instructions: "Jouez ensemble.", rewardFloors: 2, active: true,
    } });
    // 29 octobre 2026 (CET) : 18:00 Paris = 17:00 UTC, première heure d'attribution du défi d'équipe.
    clock.now = new Date("2026-10-29T17:00:00Z");
    const first = await api.getTeamDailyTowerChallenge({ ...author, teamId: team.id });
    const second = await api.getTeamDailyTowerChallenge({ communityId: "tower-a", userId: "tower-a1", teamId: team.id });
    expect(first.status).toBe("TEAM_CHALLENGE");
    if (first.status !== "TEAM_CHALLENGE" || second.status !== "TEAM_CHALLENGE") throw new Error("Défi partagé attendu");
    expect(second.attempt.id).toBe(first.attempt.id);
    expect(first.pendingReward).toBe(false);
    expect(await db.towerChallengeAttempt.count({ where: { teamId: team.id } })).toBe(1);
    expect((await api.joinTowerTeamChallenge({ ...author, attemptId: first.attempt.id })).status).toBe("JOINED");
    expect((await api.joinTowerTeamChallenge({ communityId: "tower-a", userId: "tower-a1", attemptId: first.attempt.id })).status).toBe("JOINED");
    // Audit du 23/11/2026 (1.5) : tower-a1 n'est récompensé que si le capitaine (tower-author) le confirme.
    expect((await api.confirmTowerTeamParticipant({ ...author, attemptId: first.attempt.id, participantId: "tower-a1" })).status).toBe("CONFIRMED");
    expect((await api.submitTowerChallengeProof(await proof(first.attempt.id))).status).toBe("SUBMITTED");
    expect((await api.voteTowerChallenge({ communityId: "tower-a", userId: "tower-a1", attemptId: first.attempt.id, approve: true })).status).toBe("SELF_VOTE");
    for (const userId of ["tower-a2", "tower-a3", "tower-a4"]) {
      expect((await api.voteTowerChallenge({ communityId: "tower-a", userId, attemptId: first.attempt.id, approve: true })).status).toBe("VOTED");
    }
    await db.towerChallengeAttempt.createMany({ data: ["2026-10-30T08:00:00Z", "2026-10-30T09:00:00Z"].map((rewardedAt, index) => ({
      id: "solo-cap-" + index, communityId: "tower-a", userId: "tower-author", definitionId: "tower-a-easy",
      requestKey: "solo-cap-" + index, title: "Réussite solo", instructions: "Déjà validée.", rewardFloors: 1,
      assignedAt: new Date("2026-10-30T06:00:00Z"), expiresAt: new Date("2026-11-01T06:00:00Z"),
      status: "APPROVED" as const, rewardedAt: new Date(rewardedAt),
    })) });
    clock.now = new Date("2026-10-30T18:00:00Z");
    expect(await api.settleTowerChallenge({ ...author, attemptId: first.attempt.id })).toMatchObject({
      status: "APPROVED", rewardedMembers: 1, pendingRewards: 1, userRewarded: false,
    });
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: { communityId: "tower-a", userId: "tower-a1" } } })).floorsClimbed).toBe(BigInt(2));
    expect((await db.towerChallengeProgress.findUnique({ where: { communityId_userId: author } }))?.floorsClimbed ?? BigInt(0)).toBe(BigInt(0));
    clock.now = new Date("2026-10-31T12:00:00Z");
    expect(await api.settleTowerChallenge({ ...author, attemptId: first.attempt.id })).toMatchObject({
      status: "APPROVED", rewardedMembers: 1, pendingRewards: 0, userRewarded: true, replayed: true,
    });
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).floorsClimbed).toBe(BigInt(2));
    expect(await db.towerChallengeAttemptParticipant.count({ where: { attemptId: first.attempt.id, rewardedAt: { not: null } } })).toBe(2);
  });
  // Audit du 23/11/2026, constat 1.5 : le capitaine confirme les participants ; seuls les confirmés sont récompensés.
  describe("défi d'équipe : participants confirmés par le capitaine", () => {
    const a1 = { communityId: "tower-a", userId: "tower-a1" };
    const a2 = { communityId: "tower-a", userId: "tower-a2" };
    async function teamAttempt() {
      await db.community.update({ where: { id: "tower-a" }, data: { communityTeamsEnabled: true } });
      const game = await db.game.create({ data: { id: "tower-team-game", name: "Tower Team Game", source: "MANUAL", addedById: "tower-author" } });
      const team = await db.communityTeam.create({ data: {
        id: "tower-team-a", communityId: "tower-a", gameId: game.id, createdById: "tower-author",
        name: "Les grimpeurs", description: "Défis partagés", platform: "PC", maxMembers: 5,
      } });
      await db.communityTeamMember.createMany({ data: ["tower-author", "tower-a1", "tower-a2"].map(userId => ({ communityId: "tower-a", teamId: team.id, userId })) });
      await db.userGame.createMany({ data: ["tower-author", "tower-a1", "tower-a2"].map(userId => ({ userId, gameId: game.id, owned: true, source: "PERSONAL" })) });
      await db.towerChallengeDefinition.create({ data: {
        id: "tower-a-team", communityId: "tower-a", mode: "TEAM", title: "Le défi collectif", gameId: game.id,
        instructions: "Jouez ensemble.", rewardFloors: 2, active: true,
      } });
      clock.now = new Date("2026-10-29T17:00:00Z");
      const state = await api.getTeamDailyTowerChallenge({ ...author, teamId: team.id });
      if (state.status !== "TEAM_CHALLENGE") throw new Error("Défi d'équipe attendu");
      return { teamId: team.id, attemptId: state.attempt.id };
    }
    const confirmedAt = async (attemptId: string, userId: string) =>
      (await db.towerChallengeAttemptParticipant.findUniqueOrThrow({ where: { attemptId_userId: { attemptId, userId } } })).confirmedAt;
    /** Un 6ᵉ membre vote : trois participants plus trois votants (les participants ne votent pas). Retiré à la fin du test. */
    async function withExtraVoter(run: () => Promise<void>) {
      const [community] = await db.community.findMany({ where: { id: "tower-a" }, select: { id: true } });
      await db.user.deleteMany({ where: { id: "tower-a5" } });
      await db.user.create({ data: { id: "tower-a5", discordId: "tower-a5", discordName: "tower-a5" } });
      await db.membership.create({ data: { communityId: community.id, userId: "tower-a5", status: "ACTIVE", joinedAt: new Date("2020-01-01T00:00:00Z") } });
      try { await run(); } finally { await db.user.deleteMany({ where: { id: "tower-a5" } }); }
    }

    it("un membre qui rejoint sans être confirmé n'est PAS récompensé ; le capitaine et l'auteur sont confirmés d'office", async () => {
      await withExtraVoter(async () => {
        const { attemptId } = await teamAttempt();
        expect(await api.joinTowerTeamChallenge({ ...author, attemptId })).toMatchObject({ status: "JOINED", confirmed: true });
        expect(await api.joinTowerTeamChallenge({ ...a1, attemptId })).toMatchObject({ status: "JOINED", confirmed: false });
        expect(await api.joinTowerTeamChallenge({ ...a2, attemptId })).toMatchObject({ status: "JOINED", confirmed: false });
        expect(await confirmedAt(attemptId, "tower-author")).not.toBeNull();
        expect(await confirmedAt(attemptId, "tower-a1")).toBeNull();
        // Le capitaine ne confirme que tower-a1.
        const journalRows = () => db.sensitiveOperationLog.count({ where: { action: "tower.participant_confirm" } });
        const journalBefore = await journalRows();
        expect(await api.confirmTowerTeamParticipant({ ...author, attemptId, participantId: "tower-a1" })).toMatchObject({ status: "CONFIRMED", replayed: false });
        expect(await api.confirmTowerTeamParticipant({ ...author, attemptId, participantId: "tower-a1" })).toMatchObject({ status: "CONFIRMED", replayed: true });
        // Journal des opérations sensibles (C055) : la confirmation nouvelle est journalisée UNE fois, le rejeu non.
        expect(await journalRows()).toBe(journalBefore + 1);
        expect((await api.submitTowerChallengeProof(await proof(attemptId))).status).toBe("SUBMITTED");
        for (const userId of ["tower-a3", "tower-a4", "tower-a5"]) {
          expect((await api.voteTowerChallenge({ communityId: "tower-a", userId, attemptId, approve: true })).status).toBe("VOTED");
        }
        clock.now = new Date("2026-10-30T18:00:00Z");
        // Deux confirmés (tower-author, tower-a1) sont récompensés ; tower-a2, jamais confirmé, ne l'est pas et n'est pas « en attente ».
        expect(await api.settleTowerChallenge({ ...author, attemptId })).toMatchObject({ status: "APPROVED", rewardedMembers: 2, pendingRewards: 0, userRewarded: true });
        const floors = async (userId: string) => (await db.towerChallengeProgress.findUnique({ where: { communityId_userId: { communityId: "tower-a", userId } } }))?.floorsClimbed ?? BigInt(0);
        expect(await floors("tower-author")).toBe(BigInt(2));
        expect(await floors("tower-a1")).toBe(BigInt(2));
        expect(await floors("tower-a2")).toBe(BigInt(0));
        const rewarded = await db.towerChallengeAttemptParticipant.findMany({ where: { attemptId, rewardedAt: { not: null } }, select: { userId: true }, orderBy: { userId: "asc" } });
        expect(rewarded.map(row => row.userId)).toEqual(["tower-a1", "tower-author"]);
        // Après le résultat, la liste est figée : confirmer tower-a2 est refusé et ne verse rien.
        expect(await api.confirmTowerTeamParticipant({ ...author, attemptId, participantId: "tower-a2" })).toMatchObject({ status: "CLOSED" });
        clock.now = new Date("2026-10-31T12:00:00Z");
        await api.settleTowerChallenge({ ...author, attemptId });
        expect(await floors("tower-a2")).toBe(BigInt(0));
      });
    });

    it("confirmé par le capitaine avant le résultat, le participant est récompensé", async () => {
      await withExtraVoter(async () => {
        const { attemptId } = await teamAttempt();
        await api.joinTowerTeamChallenge({ ...author, attemptId });
        await api.joinTowerTeamChallenge({ ...a1, attemptId });
        await api.joinTowerTeamChallenge({ ...a2, attemptId });
        for (const participantId of ["tower-a1", "tower-a2"]) expect((await api.confirmTowerTeamParticipant({ ...author, attemptId, participantId })).status).toBe("CONFIRMED");
        expect((await api.submitTowerChallengeProof(await proof(attemptId))).status).toBe("SUBMITTED");
        for (const userId of ["tower-a3", "tower-a4", "tower-a5"]) await api.voteTowerChallenge({ communityId: "tower-a", userId, attemptId, approve: true });
        clock.now = new Date("2026-10-30T18:00:00Z");
        expect(await api.settleTowerChallenge({ ...author, attemptId })).toMatchObject({ status: "APPROVED", rewardedMembers: 3, pendingRewards: 0 });
        expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: { communityId: "tower-a", userId: "tower-a2" } } })).floorsClimbed).toBe(BigInt(2));
      });
    });

    it("un non-capitaine ne peut pas confirmer ; un participant inconnu est refusé", async () => {
      const { attemptId } = await teamAttempt();
      await api.joinTowerTeamChallenge({ ...author, attemptId });
      await api.joinTowerTeamChallenge({ ...a1, attemptId });
      await api.joinTowerTeamChallenge({ ...a2, attemptId });
      expect(await api.confirmTowerTeamParticipant({ ...a1, attemptId, participantId: "tower-a2" })).toEqual({ status: "NOT_CAPTAIN" });
      expect(await api.confirmTowerTeamParticipant({ ...a2, attemptId, participantId: "tower-a2" })).toEqual({ status: "NOT_CAPTAIN" });
      expect(await confirmedAt(attemptId, "tower-a2")).toBeNull();
      expect(await api.confirmTowerTeamParticipant({ ...author, attemptId, participantId: "tower-a4" })).toEqual({ status: "UNAVAILABLE" });
      // Un membre d'une autre communauté ou sans accès ne confirme rien non plus.
      expect((await api.confirmTowerTeamParticipant({ communityId: "tower-a", userId: "tower-outsider", attemptId, participantId: "tower-a2" })).status).not.toBe("CONFIRMED");
    });

    it("un participant non confirmé ne peut pas déposer la preuve, et il faut deux confirmés", async () => {
      const { attemptId } = await teamAttempt();
      await api.joinTowerTeamChallenge({ ...author, attemptId });
      await api.joinTowerTeamChallenge({ ...a1, attemptId });
      // Seul le capitaine est confirmé : pas assez de confirmés pour déposer.
      expect(await api.submitTowerChallengeProof(await proof(attemptId))).toMatchObject({ status: "TEAM_NEEDS_PARTICIPANTS" });
      // Un non-confirmé ne dépose pas la preuve à la place des autres.
      expect(await api.submitTowerChallengeProof({ ...(await proof(attemptId)), userId: "tower-a1" })).toEqual({ status: "UNAVAILABLE" });
      await api.confirmTowerTeamParticipant({ ...author, attemptId, participantId: "tower-a1" });
      expect((await api.submitTowerChallengeProof(await proof(attemptId))).status).toBe("SUBMITTED");
    });

    it("le 4ᵉ gain d'équipe du jour n'est pas versé, sans erreur bloquante pour l'équipe", async () => {
      await withExtraVoter(async () => {
        const { attemptId } = await teamAttempt();
        // Trois récompenses d'équipe déjà versées à tower-a1 le même jour de Paris (hors défi du jour).
        for (const index of [0, 1, 2]) {
          await db.towerChallengeAttempt.create({ data: {
            id: "team-cap-" + index, communityId: "tower-a", userId: "tower-author", teamId: "tower-team-a", definitionId: "tower-a-team",
            requestKey: "team-2026-10-30-cap" + index, title: "Défi d'équipe passé", instructions: "Déjà validé.", rewardFloors: 1,
            assignedAt: new Date("2026-10-30T06:00:00Z"), expiresAt: new Date("2026-11-01T06:00:00Z"),
            status: "APPROVED" as const, rewardedAt: new Date("2026-10-30T09:00:00Z"),
          } });
          await db.towerChallengeAttemptParticipant.create({ data: {
            communityId: "tower-a", attemptId: "team-cap-" + index, userId: "tower-a1",
            joinedAt: new Date("2026-10-30T07:00:00Z"), confirmedAt: new Date("2026-10-30T07:00:00Z"), rewardedAt: new Date("2026-10-30T09:00:00Z"),
          } });
        }
        await api.joinTowerTeamChallenge({ ...author, attemptId });
        await api.joinTowerTeamChallenge({ ...a1, attemptId });
        await api.confirmTowerTeamParticipant({ ...author, attemptId, participantId: "tower-a1" });
        expect((await api.submitTowerChallengeProof(await proof(attemptId))).status).toBe("SUBMITTED");
        for (const userId of ["tower-a3", "tower-a4", "tower-a5"]) await api.voteTowerChallenge({ communityId: "tower-a", userId, attemptId, approve: true });
        clock.now = new Date("2026-10-30T18:00:00Z");
        // L'équipe est validée (pas d'erreur) ; tower-author est récompensé, tower-a1 (déjà 3 gains d'équipe aujourd'hui) ne l'est pas.
        expect(await api.settleTowerChallenge({ ...author, attemptId })).toMatchObject({ status: "APPROVED", rewardedMembers: 1 });
        expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: attemptId } })).status).toBe("APPROVED");
        expect((await db.towerChallengeAttemptParticipant.findUniqueOrThrow({ where: { attemptId_userId: { attemptId, userId: "tower-a1" } } })).rewardedAt).toBeNull();
        expect((await db.towerChallengeAttemptParticipant.findUniqueOrThrow({ where: { attemptId_userId: { attemptId, userId: "tower-author" } } })).rewardedAt).not.toBeNull();
      });
    });
  });
  it("laisse une preuve en attente après 24 h si aucun votant ne s’est prononcé", async () => {
    const id = await submitted();
    clock.now = new Date("2026-10-29T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "OPEN", approvals: 0, rejections: 0 });
    expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).status).toBe("SUBMITTED");
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).floorsClimbed).toBe(BigInt(0));
  });
  it("refuse une égalité après le quorum et ne récompense pas l'étage", async () => {
    const id = await submitted();
    for (const [userId, approve] of [
      ["tower-a1", true], ["tower-a2", true], ["tower-a3", false], ["tower-a4", false],
    ] as const) expect((await vote(id, userId, approve)).status).toBe("VOTED");
    clock.now = new Date("2026-10-29T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "REJECTED" });
    expect(await db.towerChallengeVote.count({ where: { attemptId: id } })).toBe(4);
    expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).status).toBe("REJECTED");
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).floorsClimbed).toBe(BigInt(0));
  });
  it("laisse une preuve sans bulletin en attente après 24 heures faute de quorum", async () => {
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", towerTestGuildId);
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const id = await submitted();
    clock.now = new Date("2026-10-29T12:00:00Z");
    const summary = await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000));
    // Sans quorum à 24 h : la clôture automatique enregistre la prolongation unique, sans rien décider.
    expect(summary.processed).toBe(1);
    expect((await api.settleTowerChallenge({ ...author, attemptId: id })).status).toBe("OPEN");
    const attempt = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } });
    expect(attempt.status).toBe("SUBMITTED");
    expect(attempt.voteExtendedAt).toEqual(clock.now);
    expect(attempt.rewardedAt).toBeNull();
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).floorsClimbed).toBe(BigInt(0));
  });
  it("signale à J+7 puis archive à J+30 sans supprimer la preuve ni créditer de récompense", async () => {
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", towerTestGuildId);
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const id = await submitted();
    const originalProof = (await proof(id)).proofText;
    // Une preuve ne reste SUBMITTED au-delà de 48 h que si son auteur n'est plus membre actif (hors clôture automatique).
    await db.membership.update({ where: { communityId_userId: { communityId: "tower-a", userId: "tower-author" } }, data: { status: "LEFT" } });
    clock.now = new Date("2026-11-04T12:00:00Z");
    const firstReport = await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000));
    expect(firstReport).toMatchObject({ reported: 1, archived: 0 });
    const [reported] = await db.$queryRaw<{ staffReportedAt: Date | null }[]>`
      SELECT "staffReportedAt" FROM "TowerChallengeAttempt" WHERE id = ${id} AND "communityId" = 'tower-a'
    `;
    expect(reported?.staffReportedAt).toEqual(clock.now);
    const replayReport = await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000));
    expect(replayReport).toMatchObject({ reported: 0, archived: 0 });
    await db.membership.update({ where: { communityId_userId: { communityId: "tower-a", userId: "tower-a1" } }, data: { role: "ADMIN" } });
    const queue = await api.getTowerChallengeStaffQueue({ communityId: "tower-a", userId: "tower-a1" });
    expect(queue).toMatchObject({ status: "STAFF_QUEUE", isStaff: true });
    if (queue.status !== "STAFF_QUEUE") throw new Error("File staff attendue");
    expect(queue.proofs.map(item => item.id)).toContain(id);

    clock.now = new Date("2026-11-27T12:00:00Z");
    const archive = await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000));
    expect(archive).toMatchObject({ reported: 0, archived: 1 });
    const [stored] = await db.$queryRaw<{
      status: string; archivedAt: Date | null; rewardedAt: Date | null; proofText: string | null; proofCode: string | null;
    }[]>`
      SELECT status, "archivedAt", "rewardedAt", "proofText", "proofCode" FROM "TowerChallengeAttempt"
      WHERE id = ${id} AND "communityId" = 'tower-a'
    `;
    expect(stored).toMatchObject({ status: "SUBMITTED", archivedAt: clock.now, rewardedAt: null, proofText: originalProof });
    expect(stored?.proofCode).toBeTruthy();
    expect(await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000))).toMatchObject({ reported: 0, archived: 0 });
  });
  it("refuse le membre externe, le membre retiré et la communauté suspendue", async () => {
    const id = await submitted();
    expect((await api.voteTowerChallenge({ communityId: "tower-a", userId: "tower-outsider", attemptId: id, approve: true })).status).toBe("UNAVAILABLE");
    expect((await api.submitTowerChallengeProof({ ...(await proof(id)), communityId: "tower-b" })).status).toBe("UNAVAILABLE");
    await db.membership.update({ where: { communityId_userId: author }, data: { status: "LEFT" } });
    expect((await settle(id)).status).toBe("UNAVAILABLE");
    await db.community.update({ where: { id: "tower-a" }, data: { status: "SUSPENDED" } });
    expect((await vote(id, "tower-a1", true)).status).toBe("UNAVAILABLE");
  });
  it("bloque la troisième récompense du jour même sous concurrence", async () => {
    const first = await submitted(1); await approve(first);
    clock.now = new Date("2026-10-29T00:00:00Z");
    const second = await submitted(2); await approve(second);
    clock.now = new Date("2026-10-29T12:00:00Z");
    const third = await submitted(3); await approve(third);
    clock.now = new Date("2026-10-30T12:00:00Z");
    const results = await Promise.all([settle(first), settle(second), settle(third)]);
    expect(results.filter(r => r.status === "APPROVED")).toHaveLength(2);
    expect(results.filter(r => r.status === "DAILY_LIMIT")).toHaveLength(1);
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).floorsClimbed).toBe(BigInt(2));
  });
  it("refuse les boutons périmés si un drapeau est OFF", async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "false");
    expect((await api.claimSoloTowerChallenge(claimInput())).status).toBe("DISABLED");
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    await db.community.update({ where: { id: "tower-a" }, data: { towerChallengesEnabled: false } });
    expect((await api.claimSoloTowerChallenge(claimInput())).status).toBe("UNAVAILABLE");
    expect(await db.towerChallengeAttempt.count()).toBe(0);
  });

  it("crée un participant Discord sans lui donner de pouvoir staff", async () => {
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const origin = { guildId: towerTestGuildId, discordId: "333333333333333333", username: "Nouveau joueur" };
    const resolved = await api.resolveTowerDiscordActor(origin);
    expect(resolved).toMatchObject({ communityId: "tower-a" });
    const person = await db.user.findUniqueOrThrow({ where: { discordId: origin.discordId } });
    expect(person.role).toBe("USER");
    expect(await db.membership.findUniqueOrThrow({ where: { communityId_userId: { communityId: "tower-a", userId: person.id } } })).toMatchObject({ status: "ACTIVE", role: "MEMBER" });
    expect(await api.resolveTowerDiscordActor(origin)).toEqual(resolved);
    expect(await db.user.count({ where: { discordId: origin.discordId } })).toBe(1);
  });
  it("ne réactive pas une appartenance retirée et ne crée rien si le module est éteint", async () => {
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const origin = { guildId: towerTestGuildId, discordId: "333333333333333333", username: "Nouveau" };
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "false");
    expect(await api.resolveTowerDiscordActor(origin)).toBeNull();
    expect(await db.user.count({ where: { discordId: origin.discordId } })).toBe(0);
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    const resolved = await api.resolveTowerDiscordActor(origin);
    if (!resolved) throw new Error("Participant attendu");
    await db.membership.update({ where: { communityId_userId: resolved }, data: { status: "REMOVED" } });
    expect(await api.resolveTowerDiscordActor(origin)).toBeNull();
    expect((await db.membership.findUniqueOrThrow({ where: { communityId_userId: resolved } })).status).toBe("REMOVED");
  });
  it("présente uniquement les défis du membre et sérialise son étage sans BigInt brut", async () => {
    const id = await claim();
    expect(await api.getTowerChallengeState({ ...author, attemptId: id })).toMatchObject({ status: "STATE", floor: "1", attempts: [{ id }] });
    expect(await api.getTowerChallengeState({ communityId: "tower-a", userId: "tower-a1", attemptId: id })).toMatchObject({ status: "STATE", attempts: [] });
    const state = await api.getTowerChallengeState(author);
    expect(() => JSON.stringify(state)).not.toThrow();
  });

  it("met en file une seule preuve et une seule réussite sans appel Discord", async () => {
    vi.stubEnv("TOWER_DISCORD_ANNOUNCE_ENABLED", "true");
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "true");
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", towerTestGuildId);
    vi.stubEnv("TOWER_DISCORD_CHANNEL_ID", "123456789012345678");
    vi.stubEnv("TOWER_DISCORD_GENERAL_CHANNEL_ID", "444444444444444444");
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const id = await submitted();
    await api.submitTowerChallengeProof(await proof(id));
    const event = await db.notificationEvent.findFirstOrThrow({ where: { sourceId: id, eventType: "TOWER_PROOF_SUBMITTED" } });
    expect(await db.notificationEvent.count({ where: { sourceId: id, eventType: "TOWER_PROOF_SUBMITTED" } })).toBe(1);
    const delivery = await db.notificationDelivery.findFirstOrThrow({ where: { eventId: event.id } });
    const { towerChallengeAnnounceResolver } = await import("./tower-challenge-announcements");
    const input = { event, delivery: delivery as unknown as import("./notification-executor").ResolveInput["delivery"], now: clock.now };
    expect(await towerChallengeAnnounceResolver.resolve(input)).toMatchObject({
      eligible: true, action: { kind: "send_channel_message_verified", channelId: "123456789012345678", message: { allowedMentions: { parse: [] }, components: expect.any(Array) } },
    });
    vi.stubEnv("TOWER_DISCORD_ANNOUNCE_ENABLED", "false");
    expect(await towerChallengeAnnounceResolver.resolve(input)).toMatchObject({ eligible: false });
    vi.stubEnv("TOWER_DISCORD_ANNOUNCE_ENABLED", "true");
    await approve(id);
    clock.now = new Date("2026-10-29T12:00:00Z");
    await Promise.all([settle(id), settle(id)]);
    const success = await db.notificationEvent.findFirstOrThrow({ where: { sourceId: id, eventType: "TOWER_CHALLENGE_APPROVED" } });
    expect(await db.notificationEvent.count({ where: { sourceId: id, eventType: "TOWER_CHALLENGE_APPROVED" } })).toBe(1);
    const successDelivery = await db.notificationDelivery.findFirstOrThrow({ where: { eventId: success.id } });
    expect(await towerChallengeAnnounceResolver.resolve({ event: success, delivery: successDelivery as unknown as typeof input.delivery, now: clock.now })).toMatchObject({
      eligible: true, action: { kind: "send_channel_message_verified", channelId: "444444444444444444", message: { allowedMentions: { parse: [] } } },
    });
  });
  it("clôture automatiquement à 24 h une seule fois et laisse sans quorum en attente", async () => {
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", towerTestGuildId);
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const id = await submitted();
    await approve(id);
    const other = { communityId: "tower-a", userId: "tower-a1" };
    const second = await api.claimSoloTowerChallenge({ ...other, requestKey: "tower-another-key-000001" });
    if (second.status !== "CLAIMED") throw new Error("Second défi attendu");
    await api.submitTowerChallengeProof({ ...(await proof(second.attemptId)), ...other });
    clock.now = new Date("2026-10-29T11:59:59Z");
    const beforeClose = await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000));
    expect(beforeClose.processed).toBe(0);
    expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).status).toBe("SUBMITTED");
    clock.now = new Date("2026-10-29T12:00:00Z");
    const summaries = await Promise.all([
      api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000)),
      api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000)),
    ]);
    expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } })).status).toBe("APPROVED");
    expect((await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: second.attemptId } })).status).toBe("SUBMITTED");
    expect(summaries.reduce((total, summary) => total + summary.processed, 0)).toBeGreaterThanOrEqual(1);
    expect(summaries.every(summary => summary.failed === 0)).toBe(true);
    expect(await db.towerChallengeAttempt.count({ where: { rewardedAt: { not: null } } })).toBe(1);
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).floorsClimbed).toBe(BigInt(1));
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "false");
    expect(await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000))).toMatchObject({ processed: 0 });
  });
  const floors = async () => (await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).floorsClimbed;
  const attemptRow = (id: string) => db.towerChallengeAttempt.findUniqueOrThrow({ where: { id } });
  it("prolonge une seule fois de 24 h sans votant, accepte un vote de la prolongation puis décide à 48 h", async () => {
    const id = await submitted();
    clock.now = new Date("2026-10-29T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "OPEN", approvals: 0, rejections: 0 });
    expect((await attemptRow(id)).voteExtendedAt).toEqual(clock.now);
    clock.now = new Date("2026-10-29T18:00:00Z");
    expect((await vote(id, "tower-a1", true)).status).toBe("VOTED");
    expect(await settle(id)).toMatchObject({ status: "OPEN" });
    expect((await attemptRow(id)).voteExtendedAt).toEqual(new Date("2026-10-29T12:00:00Z"));
    clock.now = new Date("2026-10-30T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "APPROVED", rewardFloors: 1 });
    expect((await vote(id, "tower-a3", true)).status).toBe("CLOSED");
    expect(await floors()).toBe(BigInt(1));
  });
  it("enregistre la prolongation dès le premier vote tardif sans quorum, même sans passage de la clôture", async () => {
    const id = await submitted();
    clock.now = new Date("2026-10-29T13:00:00Z");
    expect((await vote(id, "tower-a1", true)).status).toBe("VOTED");
    expect((await attemptRow(id)).voteExtendedAt).toEqual(new Date("2026-10-29T12:00:00Z"));
    clock.now = new Date("2026-10-29T18:00:00Z");
    expect((await vote(id, "tower-a2", true)).status).toBe("VOTED");
    clock.now = new Date("2026-10-30T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "APPROVED" });
    expect((await vote(id, "tower-a3", true)).status).toBe("CLOSED");
  });
  it("à 48 h sans quorum : rejet sans pénalité, état réinitialisé, une resoumission puis rejet définitif", async () => {
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", towerTestGuildId);
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const id = await submitted();
    const claimedAt = (await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).lastSoloClaimAt;
    const assignedAt = (await attemptRow(id)).assignedAt;
    const oldCode = (await attemptRow(id)).proofCode;
    clock.now = new Date("2026-10-29T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "OPEN", approvals: 0 });
    clock.now = new Date("2026-10-30T12:00:00Z");
    const first = await settle(id);
    expect(first).toMatchObject({ status: "NO_QUORUM_RESUBMIT" });
    const reset = await attemptRow(id);
    expect(reset).toMatchObject({ status: "ASSIGNED", submittedAt: null, proofText: null, rejectedAt: null,
      rewardedAt: null, quorumResubmissions: 1, voteExtendedAt: null, archivedAt: null });
    expect(reset.proofCode).toBeTruthy();
    expect(reset.proofCode).not.toBe(oldCode);
    expect(reset.resubmitUntil).toEqual(new Date("2026-11-01T12:00:00Z"));
    expect(reset.assignedAt).toEqual(assignedAt);
    expect(await db.towerChallengeVote.count({ where: { attemptId: id } })).toBe(0);
    // Aucune pénalité : étages et quota de 12 h intacts, aucune annonce de refus.
    expect(await floors()).toBe(BigInt(0));
    expect((await db.towerChallengeProgress.findUniqueOrThrow({ where: { communityId_userId: author } })).lastSoloClaimAt).toEqual(claimedAt);
    expect(await db.notificationEvent.count({ where: { communityId: "tower-a", sourceId: id, eventType: "TOWER_CHALLENGE_REJECTED" } })).toBe(0);
    // Resoumission : nouveau code obligatoire, l'ancienne preuve est refusée.
    const stale = { ...author, attemptId: id, proofText: "Voici ma réalisation. " + "TWR-ANCIEN", proofChannelId: "123456789012345678", proofMessageId: "223456789012345678", publicationConsent: true };
    expect((await api.submitTowerChallengeProof(stale)).status).toBe("PROOF_CODE_REQUIRED");
    expect((await api.submitTowerChallengeProof(await proof(id))).status).toBe("SUBMITTED");
    expect((await attemptRow(id)).submittedAt).toEqual(clock.now);
    // Second dépôt sans aucun votant : rejet définitif, sans pénalité, pas de seconde resoumission.
    clock.now = new Date("2026-10-31T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "OPEN" });
    clock.now = new Date("2026-11-01T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "REJECTED", noQuorum: true });
    expect(await attemptRow(id)).toMatchObject({ status: "REJECTED", rewardedAt: null, quorumResubmissions: 1 });
    expect(await floors()).toBe(BigInt(0));
    expect(await db.notificationEvent.count({ where: { communityId: "tower-a", sourceId: id, eventType: "TOWER_CHALLENGE_REJECTED" } })).toBe(1);
  });
  it("refuse la resoumission après sa fenêtre de 48 h", async () => {
    const id = await submitted();
    clock.now = new Date("2026-10-30T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "NO_QUORUM_RESUBMIT" });
    const proofInput = await proof(id);
    clock.now = new Date("2026-11-01T12:00:00Z");
    expect((await api.submitTowerChallengeProof(proofInput)).status).toBe("EXPIRED");
    expect((await attemptRow(id)).status).toBe("ASSIGNED");
  });
  it("la clôture automatique prolonge à 24 h puis rejette sans quorum à 48 h, une seule fois sous concurrence", async () => {
    vi.stubEnv("TOWER_DISCORD_GUILD_ID", towerTestGuildId);
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const id = await submitted();
    clock.now = new Date("2026-10-29T12:00:00Z");
    await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000));
    expect((await attemptRow(id)).voteExtendedAt).toEqual(clock.now);
    clock.now = new Date("2026-10-30T11:59:59Z");
    await api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000));
    expect((await attemptRow(id)).status).toBe("SUBMITTED");
    clock.now = new Date("2026-10-30T12:00:00Z");
    const summaries = await Promise.all([
      api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000)),
      api.settleDueTowerChallenges(new Date(clock.now.getTime() + 5000)),
    ]);
    expect(summaries.every(summary => summary.failed === 0)).toBe(true);
    expect(await attemptRow(id)).toMatchObject({ status: "ASSIGNED", quorumResubmissions: 1, submittedAt: null });
    expect(await floors()).toBe(BigInt(0));
  });
  it("une égalité à 48 h reste non validée et n'ouvre pas de resoumission", async () => {
    const id = await submitted();
    clock.now = new Date("2026-10-29T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "OPEN" });
    await vote(id, "tower-a1", true); await vote(id, "tower-a2", false); await vote(id, "tower-a3", true); await vote(id, "tower-a4", false);
    clock.now = new Date("2026-10-30T12:00:00Z");
    expect(await settle(id)).toMatchObject({ status: "REJECTED" });
    expect(await attemptRow(id)).toMatchObject({ status: "REJECTED", quorumResubmissions: 0 });
    expect(await floors()).toBe(BigInt(0));
  });
  it("refuse en base une troisième resoumission et une seconde contestation du même défi", async () => {
    const id = await submitted();
    await expect(db.$executeRaw`UPDATE "TowerChallengeAttempt" SET "quorumResubmissions" = 2 WHERE id = ${id}`).rejects.toThrow();
    await markRejected(id);
    const insert = (appealId: string) => db.$executeRaw`
      INSERT INTO "TowerChallengeAppeal" (id, "communityId", "attemptId", "authorUserId", reason, "createdAt", "dueAt", status)
      VALUES (${appealId}, 'tower-a', ${id}, 'tower-author', 'Motif', ${clock.now}, ${clock.now}, 'OPEN')
    `;
    await insert("appeal-unique-1");
    await expect(insert("appeal-unique-2")).rejects.toThrow();
  });
  it("importe le pack de départ une seule fois sans réactiver un défi désactivé", async () => {
    await db.community.update({ where: { id: "tower-a" }, data: { discordGuildId: towerTestGuildId } });
    const first = await api.importSoloTowerChallengeStarterPack({ guildId: towerTestGuildId });
    expect(first).toEqual({ status: "IMPORTED", added: TOWER_SOLO_IMPORT_PACK.length, alreadyPresent: 0 });

    const starterChallenge = await db.towerChallengeDefinition.findFirstOrThrow({
      where: { communityId: "tower-a", title: "Le guide touristique du chaos" },
      select: { id: true },
    });
    await db.towerChallengeDefinition.update({ where: { id: starterChallenge.id }, data: { active: false } });
    const second = await api.importSoloTowerChallengeStarterPack({ guildId: towerTestGuildId });
    expect(second).toEqual({ status: "IMPORTED", added: 0, alreadyPresent: TOWER_SOLO_IMPORT_PACK.length });
    expect(await db.towerChallengeDefinition.count({ where: { communityId: "tower-a", mode: "SOLO" } })).toBe(TOWER_SOLO_IMPORT_PACK.length + 1);
    expect(await db.towerChallengeDefinition.findFirstOrThrow({
      where: { communityId: "tower-a", title: "Le guide touristique du chaos" },
      select: { active: true },
    })).toEqual({ active: false });
  });

});

