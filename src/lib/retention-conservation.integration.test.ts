import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Préparation de la bascule Q5 (docs/RETENTION_BASCULE.md) : preuve, par un passage RÉEL de `runRetentionCleanup`
 * (`dryRun: false`) sur des données anciennes, que ce qui doit être CONSERVÉ survit, et que le passage efface bien
 * ce qu'il annonce (témoins « effacés », sinon un test qui ne purge rien passerait à vide).
 * Toutes les dates sont relatives à l'instant d'exécution. Nécessite `TEST_DATABASE_URL` (base Postgres locale
 * jetable, jamais Neon) — suite SKIPPÉE si absente.
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  return { prisma: new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) };
});

if (!TEST_DATABASE_URL) {
  console.warn("[retention-conservation.integration.test] TEST_DATABASE_URL absente — suite SKIPPÉE.");
}

const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!TEST_DATABASE_URL)("retention — conservation lors d'un passage réel", () => {
  let db: import("@prisma/client").PrismaClient;
  let runner: typeof import("./retention-runner");
  let sessionsLib: typeof import("./sessions");
  let wall: typeof import("./wallclock");
  let defaultCommunityLib: typeof import("./default-community");
  let achievementsLib: typeof import("./group-achievements");
  let fetchMock: ReturnType<typeof vi.fn>;
  let communityId: string;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as import("@prisma/client").PrismaClient;
    runner = await import("./retention-runner");
    sessionsLib = await import("./sessions");
    wall = await import("./wallclock");
    defaultCommunityLib = await import("./default-community");
    achievementsLib = await import("./group-achievements");
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  beforeEach(async () => {
    await db.$executeRawUnsafe(
      `TRUNCATE "NotificationDelivery", "NotificationEvent", "ChatReaction", "ChatMessage", "SessionInvite", "Vote", "Proposal", "Session", "InstantSession", "Notification", "SeasonSnapshot", "Season", "Tournament", "Game", "User", "GroupAchievement", "GroupActiveWeek", "GroupSessionStats", "GroupGameStat", "Badge", "SensitiveOperationLog", "ServerErrorLog", "AccountDeletionLog", "Community" CASCADE`
    );
    // La ligne de verrou vient d'une migration ; d'autres suites la vident. Sans elle, un passage réel s'arrête (`lock_not_acquired`).
    await db.$executeRawUnsafe(
      `INSERT INTO "CronLock" ("name", "lockedAt", "token") VALUES ('retention-cleanup', NULL, NULL) ON CONFLICT ("name") DO UPDATE SET "lockedAt" = NULL, "token" = NULL`
    );
    defaultCommunityLib.resetDefaultCommunityIdCache();
    communityId = await defaultCommunityLib.getDefaultCommunityId();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  let counter = 0;
  const uniq = (label: string) => `${label}-${(counter += 1)}`;

  async function makeUser() {
    const id = uniq("user");
    const user = await db.user.create({ data: { discordId: id, discordName: id } });
    await db.membership.create({ data: { communityId, userId: user.id, status: "ACTIVE" } });
    return user;
  }

  /** `daysAgo` jours avant maintenant, en heure murale (convention de `Session.date`). */
  async function makeSession(
    createdById: string,
    daysAgo: number,
    o: Partial<{ status: "VOTING" | "SCHEDULED" | "DONE" | "CANCELLED"; superlativeVotingClosed: boolean; chronicle: string }> = {}
  ) {
    return db.session.create({
      data: {
        date: new Date(wall.wallClockNow().getTime() - daysAgo * DAY),
        status: o.status ?? "DONE",
        createdById,
        announceViaBot: false,
        superlativeVotingClosed: o.superlativeVotingClosed ?? true,
        chronicle: o.chronicle,
      },
    });
  }

  const realAgo = (days: number) => new Date(Date.now() - days * DAY);

  it("passage réel : efface les témoins, conserve tout le reste (XP, résultats, trophées, Tower, journaux, signalements, soirées bloquées ou actives)", async () => {
    const creator = await makeUser();
    const player = await makeUser();
    const game = await db.game.create({ data: { name: uniq("game"), source: "MANUAL", addedById: creator.id } });

    // --- Témoins : ce que la purge DOIT effacer -------------------------------------------------------------
    const purgeable = await makeSession(creator.id, 30);
    await db.chatMessage.create({ data: { sessionId: purgeable.id, userId: player.id, content: "vieux message" } });
    await db.sessionResult.create({ data: { sessionId: purgeable.id, userId: player.id, placement: 1, gameId: game.id, gameName: game.name, sessionDate: purgeable.date } });
    await db.sessionAttendance.create({ data: { sessionId: purgeable.id, communityId, userId: player.id, present: true } });
    await db.xpEvent.create({ data: { communityId, userId: player.id, reason: "PARTICIPATE", sourceId: purgeable.id, amount: 10 } });

    const oldEndedInstant = await db.instantSession.create({
      data: { createdById: creator.id, gameId: game.id, status: "ENDED", createdAt: realAgo(40), expiresAt: realAgo(39), endedAt: realAgo(30), communityId },
    });
    const oldDeliveryEvent = await db.notificationEvent.create({ data: { category: "SESSION", eventType: "SESSION_CREATED", sourceId: uniq("s"), occurrence: uniq("occ") } });
    const oldSentDelivery = await db.notificationDelivery.create({
      data: { eventId: oldDeliveryEvent.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND", recipientKey: "channel", targetSlot: uniq("slot"), status: "SENT", createdAt: realAgo(60) },
    });

    // Saison : une close (palmarès) et l'active (début il y a 5 jours) ; une notification lue d'avant la saison active.
    const closedSeason = await db.season.create({ data: { communityId, number: 1, name: "Saison 1", startDate: wall.wallClockNow(), endDate: wall.wallClockNow(), isActive: false } });
    await db.seasonSnapshot.create({ data: { seasonId: closedSeason.id, userId: player.id, xp: 900, level: 5, rank: "Or", position: 1 } });
    await db.season.create({
      data: { communityId, number: 2, name: "Saison 2", startDate: new Date(wall.wallClockNow().getTime() - 5 * DAY), endDate: new Date(wall.wallClockNow().getTime() + 25 * DAY), isActive: true },
    });
    const oldRead = await db.notification.create({ data: { userId: player.id, communityId, type: "SESSION_CREATED", title: "t", message: "m", read: true, createdAt: realAgo(20) } });

    // --- À CONSERVER ----------------------------------------------------------------------------------------
    const unreadOld = await db.notification.create({ data: { userId: player.id, communityId, type: "SESSION_CREATED", title: "t", message: "m", read: false, createdAt: realAgo(200) } });
    const failedEvent = await db.notificationEvent.create({ data: { category: "SESSION", eventType: "SESSION_CREATED", sourceId: uniq("s"), occurrence: uniq("occ") } });
    await db.notificationDelivery.create({
      data: { eventId: failedEvent.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND", recipientKey: "channel", targetSlot: uniq("slot"), status: "FAILED", createdAt: realAgo(90) },
    });
    const fixedEvent = await db.notificationEvent.create({ data: { category: "SESSION", eventType: "SESSION_CREATED", sourceId: uniq("s"), occurrence: "" } });
    await db.notificationDelivery.create({
      data: { eventId: fixedEvent.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND", recipientKey: "channel", targetSlot: uniq("slot"), status: "SENT", createdAt: realAgo(90) },
    });

    // Soirées qui doivent survivre : récente, active ancienne, vote non clos, dette impayée, chronique.
    const recentDone = await makeSession(creator.id, 1);
    const oldScheduled = await makeSession(creator.id, 60, { status: "SCHEDULED" });
    const oldVoting = await makeSession(creator.id, 90, { status: "VOTING" });
    const votePending = await makeSession(creator.id, 30, { superlativeVotingClosed: false });
    const withDebt = await makeSession(creator.id, 30);
    await db.debt.create({ data: { debtorId: player.id, sessionId: withDebt.id, reason: "gage", paidAt: null } });
    const chronicled = await makeSession(creator.id, 30, { chronicle: "Récit de la soirée" });
    const activeInstant = await db.instantSession.create({
      data: { createdById: creator.id, gameId: game.id, status: "ACTIVE", createdAt: realAgo(60), expiresAt: realAgo(59), communityId },
    });
    const recentEndedInstant = await db.instantSession.create({
      data: { createdById: creator.id, gameId: game.id, status: "ENDED", createdAt: realAgo(3), expiresAt: realAgo(2), endedAt: realAgo(2), communityId },
    });

    // XP, badges, stats de groupe, trophées, Tower, journaux, signalement ouvert.
    await db.userLifetimeStats.create({ data: { userId: player.id, tournamentsParticipatedCount: 7 } });
    const badge = await db.badge.create({ data: { name: uniq("badge"), icon: "x", description: "d", category: "PARTICIPATION", rarity: "COMMON", criteria: {}, modifiedById: creator.id } });
    await db.userBadge.create({ data: { communityId, userId: player.id, badgeId: badge.id } });
    await db.groupSessionStats.create({ data: { communityId, totalSessionsPlayed: 42 } });
    const def = achievementsLib.GROUP_ACHIEVEMENT_DEFS[0];
    await db.groupAchievement.create({ data: { ...def, communityId, unlockedAt: realAgo(100) } });
    await db.towerSeasonAward.create({
      data: { communityId, userId: player.id, seasonStartAt: realAgo(300), seasonName: "Tower S1", place: 1, awardedAt: realAgo(250), expiresAt: realAgo(-100) },
    });
    await db.sensitiveOperationLog.create({ data: { action: "xp_correction", outcome: "ok", createdAt: realAgo(400) } });
    await db.serverErrorLog.create({ data: { fingerprint: uniq("fp"), context: "cron", code: "E", message: "m", createdAt: realAgo(400), lastAt: realAgo(400) } });
    await db.accountDeletionLog.create({ data: { userId: uniq("gone"), summary: {}, createdAt: realAgo(400) } });
    await db.moderationReport.create({
      data: { communityId, guildId: "g", channelId: "c", messageId: uniq("m"), authorDiscordId: "a", reporterDiscordId: "r", messageUrl: "https://discord.com/x", excerpt: "e", createdAt: realAgo(200), closedAt: null },
    });

    const counts = async () => ({
      xpEvent: await db.xpEvent.count(),
      userBadge: await db.userBadge.count(),
      lifetime: await db.userLifetimeStats.count(),
      groupStats: (await db.groupSessionStats.findFirstOrThrow()).totalSessionsPlayed,
      groupAchievement: await db.groupAchievement.count(),
      seasonSnapshot: await db.seasonSnapshot.count(),
      tower: await db.towerSeasonAward.count(),
      sensitiveLog: await db.sensitiveOperationLog.count(),
      errorLog: await db.serverErrorLog.count(),
      deletionLog: await db.accountDeletionLog.count(),
      reportOpen: await db.moderationReport.count({ where: { closedAt: null } }),
      events: await db.notificationEvent.count(),
      failedOrFixedDeliveries: await db.notificationDelivery.count({ where: { id: { not: oldSentDelivery.id } } }),
    });
    const before = await counts();

    const report = await runner.runRetentionCleanup({ dryRun: false });

    expect(report.errors).toEqual([]);
    expect(report.stoppedReason).toBe("completed");

    // Témoins effacés : le passage a réellement tourné.
    expect(report.sessionRowPurge?.purgedSessionIds).toEqual([purgeable.id]);
    expect(await db.session.findUnique({ where: { id: purgeable.id } })).toBeNull();
    expect(await db.chatMessage.count()).toBe(0);
    expect(await db.instantSession.findUnique({ where: { id: oldEndedInstant.id } })).toBeNull();
    expect(await db.notification.findUnique({ where: { id: oldRead.id } })).toBeNull();
    expect(await db.notificationDelivery.findUnique({ where: { id: oldSentDelivery.id } })).toBeNull();

    // Les résumés durables de la soirée effacée survivent, détachés de la ligne Session.
    expect(await db.sessionResult.findFirstOrThrow({ where: { userId: player.id } })).toMatchObject({ sessionId: null, placement: 1, gameName: game.name });
    expect(await db.sessionAttendance.findFirstOrThrow({ where: { userId: player.id } })).toMatchObject({ sessionId: null, present: true });

    // Conservé tel quel.
    expect(await counts()).toEqual(before);
    for (const s of [recentDone, oldScheduled, oldVoting, votePending, withDebt, chronicled]) {
      expect(await db.session.findUnique({ where: { id: s.id } }), `soirée ${s.id} (${s.status})`).not.toBeNull();
    }
    expect(report.sessionRowPurge?.blockedSessions.map((b) => b.reason).sort()).toEqual(["chronicle", "debt_unpaid", "superlative_voting_pending"]);
    expect(await db.debt.count({ where: { paidAt: null } })).toBe(1);
    expect(await db.notification.findUnique({ where: { id: unreadOld.id } })).not.toBeNull();
    expect(await db.instantSession.findUnique({ where: { id: activeInstant.id } })).not.toBeNull();
    expect(await db.instantSession.findUnique({ where: { id: recentEndedInstant.id } })).not.toBeNull();
  });

  it("un passage de simulation ne modifie rien et annonce ce que le passage réel effacerait", async () => {
    const creator = await makeUser();
    const old = await makeSession(creator.id, 30);
    await db.chatMessage.create({ data: { sessionId: old.id, userId: creator.id, content: "m" } });

    const report = await runner.runRetentionCleanup({ dryRun: true });

    expect(report.sessionRowPurge?.purgedSessionIds).toEqual([old.id]);
    expect(report.chat?.messagesAffected).toBe(1);
    expect(await db.session.count()).toBe(1);
    expect(await db.chatMessage.count()).toBe(1);
  });

  describe("fenêtre d'historique des soirées jouées (365 j) face à la purge de la ligne (7 j)", () => {
    it("une soirée DONE de 30 jours est bien visible dans l'historique (fenêtre de 365 jours)", async () => {
      const creator = await makeUser();
      const done = await makeSession(creator.id, 30);
      expect(sessionsLib.isSessionVisibleInHistory({ status: done.status, date: done.date })).toBe(true);
    });

    // DÉFAUT CONNU, décision de Maxime requise AVANT la bascule (docs/RETENTION_BASCULE.md § 6, point 1) :
    // `sessionPurgeEligibility` fait expirer la ligne d'une soirée DONE au bout de 7 jours, alors que l'historique
    // l'affiche 365 jours. `it.fails` documente l'invariant voulu : il passera au rouge le jour où la purge sera
    // alignée sur la fenêtre de 365 jours — retirer alors le `.fails`.
    it.fails("[DÉFAUT CONNU] une soirée DONE encore visible dans l'historique survit à un passage réel", async () => {
      const creator = await makeUser();
      const done = await makeSession(creator.id, 30);
      await runner.runRetentionCleanup({ dryRun: false });
      expect(await db.session.findUnique({ where: { id: done.id } })).not.toBeNull();
    });
  });
});
