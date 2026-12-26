import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { TOURNAMENT_XP_WEEKLY_CAP } from "@/lib/xp";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const effects = vi.hoisted(() => ({ announceBadge: vi.fn(), notify: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: process.env.TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL }) : {} };
});
// Aucun appel Discord depuis un test ; tout le reste (finalisation, XP, badges) est réel.
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
vi.mock("@/lib/discord-badge-unlocked", () => ({ announceBadgeUnlocked: effects.announceBadge }));
vi.mock("@/lib/notifications", () => ({ createNotification: effects.notify }));
vi.mock("@/lib/community-announce", () => ({ postToCommunity: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/lib/thread-close-on-end", () => ({ closeThreadOnEndSafely: vi.fn() }));
if (!TEST_DATABASE_URL) console.warn("[tournament-wins] TEST_DATABASE_URL absente : tests PostgreSQL SKIPPÉS, victoires de tournoi NON validées sur SQL réel.");

const DAY = 86_400_000;

describe.skipIf(!TEST_DATABASE_URL)("victoires de tournoi, seul et en équipe (PostgreSQL isolée)", () => {
  let db: PrismaClient;
  let tournaments: typeof import("./tournaments");
  let wins: typeof import("./tournament-wins");
  let badges: typeof import("./badges");
  let customization: typeof import("./profile-customization");
  let backfill: typeof import("./backfill-badges");
  let communityId: string;
  let otherId: string;
  let gameId: string;
  let badgeId: string;
  let players: string[];

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    [tournaments, wins, badges, customization, backfill] = await Promise.all([
      import("./tournaments"), import("./tournament-wins"), import("./badges"), import("./profile-customization"), import("./backfill-badges"),
    ]);
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    effects.announceBadge.mockReset();
    effects.notify.mockReset();
    await db.$executeRawUnsafe('TRUNCATE "NotificationDelivery", "NotificationEvent", "Tournament", "Badge", "Game", "User", "Community" CASCADE');
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    communityId = await (await import("@/lib/default-community")).getDefaultCommunityId();
    otherId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    players = [];
    for (const name of ["a", "b", "c", "d"]) players.push(await member(name));
    gameId = (await db.game.create({ data: { name: "g", source: "MANUAL", addedById: players[0] } })).id;
    badgeId = await badge(1);
  }, 30_000);

  async function member(name: string) {
    const { id: userId } = await db.user.create({ data: { discordId: `wins-${name}`, discordName: name } });
    await db.membership.create({ data: { userId, communityId, status: "ACTIVE", joinedAt: new Date(Date.now() - 30 * DAY) } });
    return userId;
  }
  async function badge(count: number) {
    return (await db.badge.create({ data: { name: `Champion ${count}`, icon: "🏆", description: "", category: "ENGAGEMENT", rarity: "EPIC", criteria: { type: "TOURNAMENTS_WON", count }, xpReward: 100, modifiedById: players[0] } })).id;
  }
  /** Vrai tournoi à 4 joueurs, joué par `declareWinner` ; `players[0]` (et son équipe) gagne. Rend l'identifiant et les vainqueurs. */
  async function play(format: "INDIVIDUAL" | "TEAMS") {
    const me = players[0];
    const { id } = await db.tournament.create({ data: { name: "t", gameId, createdById: me, maxPlayers: 4, format, communityId: null } });
    for (const userId of players) await db.tournamentParticipant.create({ data: { tournamentId: id, userId } });
    await db.$transaction((tx) => tournaments.buildBracketInTransaction(tx, id));
    const team = await db.tournamentTeamMember.findFirst({ where: { tournamentId: id, userId: me } });
    for (const round of team ? [1] : [1, 2]) {
      for (const match of await db.tournamentMatch.findMany({ where: { tournamentId: id, round } })) {
        const winner = team?.teamId ?? ([match.player1Id, match.player2Id].includes(me) ? me : match.player1Id!);
        // Double clic : un seul des deux appels tranche le match.
        const results = await Promise.all([tournaments.declareWinner(match.id, winner, me), tournaments.declareWinner(match.id, winner, me)]);
        expect(results.filter((result) => result.ok)).toHaveLength(1);
      }
    }
    expect((await db.tournament.findUniqueOrThrow({ where: { id } })).status).toBe("DONE");
    const winners = team ? (await db.tournamentTeamMember.findMany({ where: { teamId: team.teamId } })).map((row) => row.userId) : [me];
    return { id, winners };
  }
  const count = (userId = players[0], cid = communityId) => wins.countAllTournamentWins(userId, cid);
  const owners = async (id = badgeId) => (await db.userBadge.findMany({ where: { badgeId: id } })).map((row) => row.userId).sort();
  const profileWins = async (userId: string) => {
    const { loadProfileV6 } = await import("./profile-v6");
    const [user, stats] = await Promise.all([db.user.findUniqueOrThrow({ where: { id: userId } }), (await import("./member-stats")).getMemberStats(userId, communityId)]);
    return (await loadProfileV6({ ...user, ...stats }, communityId)).badgeStats.tournamentsWon;
  };

  it("en équipe : les deux coéquipiers ont la victoire, le badge et le cosmétique ; les perdants rien", async () => {
    const { winners } = await play("TEAMS");
    expect(winners).toHaveLength(2);
    for (const userId of players) {
      const expected = winners.includes(userId) ? 1 : 0;
      expect(await count(userId)).toBe(expected);
      expect(await profileWins(userId)).toBe(expected);
      expect((await customization.loadEarnProgress(userId, communityId)).tournamentWins).toBe(expected);
    }
    expect(await owners()).toEqual([...winners].sort());
    expect(await db.xpEvent.count({ where: { reason: "BADGE_UNLOCKED" } })).toBe(2);
    expect(await count(players[0], otherId)).toBe(0);
  });

  it("seul puis en équipe : chaque tournoi compte une fois, avant comme après sa suppression", async () => {
    const [solo, team] = [await play("INDIVIDUAL"), await play("TEAMS")];
    expect(await count()).toBe(2);
    await db.tournament.deleteMany({ where: { id: { in: [solo.id, team.id] } } });
    expect(await count()).toBe(2);
    expect((await customization.loadEarnProgress(players[0], communityId)).tournamentWins).toBe(2);
    expect(await customization.syncEarnedEntitlements(players[0], communityId)).toEqual(expect.arrayContaining(["frame-champion", "name-fire"]));
  });

  it.each(["moins de 3 participants établis", "plafond hebdomadaire atteint"])("victoire sans XP (%s) : comptée pour les cosmétiques, jauge du badge à 0, aucun badge, ni normal ni au rattrapage", async (reason) => {
    // Le plafond compte tous les gains de tournoi de la semaine : des 2es places suffisent, sans aucune victoire.
    if (reason.startsWith("plafond")) await db.xpEvent.createMany({ data: players.flatMap((userId) => Array.from({ length: TOURNAMENT_XP_WEEKLY_CAP }, (_, i) => ({ communityId, userId, reason: "TOURNAMENT_RESULT" as const, sourceId: `ancien-${i}:2nd:${userId}`, amount: 1 }))) });
    else await db.membership.updateMany({ where: { userId: { in: players.slice(2) } }, data: { joinedAt: new Date() } });
    const { winners } = await play("TEAMS");
    await play("INDIVIDUAL");
    expect(await db.xpEvent.count({ where: { reason: "TOURNAMENT_RESULT", sourceId: { contains: ":1st" } } })).toBe(0);
    const mate = winners.find((id) => id !== players[0])!;
    for (const [userId, expected] of [[players[0], 2], [mate, 1]] as const) {
      expect(await count(userId)).toBe(expected);
      // La jauge suit la règle du badge : jamais « 1/1 » sur un badge verrouillé.
      expect(await profileWins(userId)).toBe(0);
      expect((await customization.loadEarnProgress(userId, communityId)).tournamentWins).toBe(expected);
      await badges.checkTournamentBadges(userId, null);
    }
    expect(await backfill.backfillTournamentBadges({ execute: true })).toMatchObject({ missing: 0, awarded: 0 });
    expect(await owners()).toEqual([]);
    expect(await db.xpEvent.count({ where: { reason: "BADGE_UNLOCKED" } })).toBe(0);
  });

  it("tournoi annulé, 2e place, et registre d'un autre joueur : jamais une victoire", async () => {
    await db.tournament.create({ data: { name: "annulé", gameId, createdById: players[0], maxPlayers: 4, status: "CANCELLED", championId: players[0] } });
    await db.xpEvent.createMany({ data: [`t1:2nd:${players[0]}`, `t2:semi:${players[0]}`, `t3:1st:${players[1]}`].map((sourceId) => ({ communityId, userId: players[0], reason: "TOURNAMENT_RESULT" as const, sourceId, amount: 1 })) });
    expect(await count()).toBe(0);
  });

  it("rattrapage : essai sans écriture, puis une seule attribution même en double appel, sans notification", async () => {
    const { id, winners } = await play("TEAMS");
    // Situation de production : la victoire n'avait rien débloqué, et le tournoi a pu être supprimé depuis.
    await db.userBadge.deleteMany();
    await db.xpEvent.deleteMany({ where: { reason: "BADGE_UNLOCKED" } });
    await db.tournament.delete({ where: { id } });
    const loser = players.find((userId) => !winners.includes(userId))!;
    await db.userBadge.create({ data: { communityId, userId: loser, badgeId } });
    const before = await db.communityMemberStats.findMany({ orderBy: { userId: "asc" } });
    effects.announceBadge.mockReset();
    effects.notify.mockReset();

    expect(await backfill.backfillTournamentBadges()).toEqual({ execute: false, communities: 2, missing: 2, awarded: 0 });
    expect(await owners()).toEqual([loser]);
    expect(await db.communityMemberStats.findMany({ orderBy: { userId: "asc" } })).toEqual(before);

    // Deux rattrapages en même temps : un badge et une récompense par vainqueur.
    const runs = await Promise.all([backfill.backfillTournamentBadges({ execute: true }), backfill.backfillTournamentBadges({ execute: true })]);
    expect(runs[0].awarded + runs[1].awarded).toBe(2);
    expect(await backfill.backfillTournamentBadges({ execute: true })).toMatchObject({ missing: 0, awarded: 0 });
    // Un badge déjà acquis n'est jamais retiré, même sans victoire retrouvée.
    expect(await owners()).toEqual([...winners, loser].sort());
    expect(await db.xpEvent.count({ where: { reason: "BADGE_UNLOCKED" } })).toBe(2);
    for (const userId of winners) {
      const xp = (rows: typeof before) => rows.find((row) => row.userId === userId)!.xpTotal;
      expect(xp(await db.communityMemberStats.findMany()) - xp(before)).toBe(100);
    }
    expect(effects.announceBadge).not.toHaveBeenCalled();
    expect(effects.notify).not.toHaveBeenCalled();
  });

  /** Situation de production : une victoire en équipe qui n'avait rien débloqué. */
  async function forgotten() {
    const { winners } = await play("TEAMS");
    await db.userBadge.deleteMany();
    await db.xpEvent.deleteMany({ where: { reason: "BADGE_UNLOCKED" } });
    await db.communityMemberStats.updateMany({ data: { xpTotal: 0, xpBalance: 0, xpLifetime: 0 } });
    await db.levelUpEvent.deleteMany();
    effects.announceBadge.mockReset();
    effects.notify.mockReset();
    return winners;
  }

  it.each(["membre parti puis revenu", "serveur suspendu puis réactivé"])("%s : son ancien badge est rattrapé sans annonce, ni au rattrapage ni au retour", async (absence) => {
    const [me, mate] = await forgotten();
    const away = (gone: boolean) => absence.startsWith("membre")
      ? db.membership.updateMany({ where: { userId: mate }, data: { status: gone ? "REMOVED" : "ACTIVE" } })
      : db.community.updateMany({ where: { id: communityId }, data: { status: gone ? "SUSPENDED" : "ACTIVE" } });
    await away(true);
    await backfill.backfillTournamentBadges({ execute: true });
    expect(await owners()).toEqual([me, mate].sort());
    // Aucun XP tant que la personne ne peut pas progresser.
    expect(await db.xpEvent.count({ where: { userId: mate, reason: "BADGE_UNLOCKED" } })).toBe(0);
    await away(false);
    await badges.checkTournamentBadges(mate, null);
    expect(effects.announceBadge).not.toHaveBeenCalled();
    expect(await db.xpEvent.count({ where: { userId: mate, reason: "BADGE_UNLOCKED" } })).toBe(1);
  });

  it("rattrapage : même XP et même niveau franchi que le déblocage normal, sans annonce", async () => {
    const [me, mate] = await forgotten();
    await db.communityMemberStats.updateMany({ data: { streakCount: 30 } });
    await badges.checkTournamentBadges(me, null);
    effects.notify.mockReset();
    effects.announceBadge.mockReset();
    await backfill.backfillTournamentBadges({ execute: true });
    const gained = async (userId: string) => ({
      xp: (await db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } })).xpLifetime,
      levels: (await db.levelUpEvent.findMany({ where: { userId } })).map((event) => event.level),
    });
    expect((await gained(me)).levels).toHaveLength(1);
    expect(await gained(mate)).toEqual(await gained(me));
    expect(effects.announceBadge).not.toHaveBeenCalled();
    expect(effects.notify).not.toHaveBeenCalled();
  });

  it("rattrapage et déblocage normal simultanés : un seul badge, une seule récompense ; membre parti sans XP", async () => {
    const { winners } = await play("TEAMS");
    await db.userBadge.deleteMany();
    await db.xpEvent.deleteMany({ where: { reason: "BADGE_UNLOCKED" } });
    await db.membership.updateMany({ where: { userId: winners[1] }, data: { status: "REMOVED" } });
    await Promise.all([backfill.backfillTournamentBadges({ execute: true }), badges.checkTournamentBadges(winners[0], null), badges.checkTournamentBadges(winners[0], null)]);
    // Le membre parti garde son badge, en silence, sans XP.
    expect(await owners()).toEqual([...winners].sort());
    expect(await db.xpEvent.count({ where: { reason: "BADGE_UNLOCKED" } })).toBe(1);
  });
});
