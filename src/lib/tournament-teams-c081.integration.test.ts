import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Preuve automatisée de C081 (tournois par équipes, poule unique à 5 équipes), amendement n° 2 du 27/11 : un test PostgreSQL
 * multi-comptes tient lieu de test réel. TESTS SEULEMENT : aucun code applicatif n'est modifié ici. Aucun Discord réel (les envois
 * sont simulés), jamais Neon, un seul fichier à la fois sur la base locale.
 *
 * Le temps est avancé en décalant vers le passé les instants déjà écrits (ouverture des journées et déclarations) : le code testé
 * lit l'horloge réelle, donc « avancer de 48 h » = reculer toutes les dates stockées de 48 h.
 */
const { awardXp, postToCommunity } = vi.hoisted(() => ({ awardXp: vi.fn(), postToCommunity: vi.fn() }));
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: process.env.TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/xp-actions", () => ({ awardXp }));
vi.mock("@/lib/community-announce", () => ({ postToCommunity }));
vi.mock("@/lib/badges", () => ({ checkTournamentBadges: vi.fn() }));
vi.mock("@/lib/thread-close-on-end", () => ({ closeThreadOnEndSafely: vi.fn() }));
if (!TEST_DATABASE_URL) console.warn("[tournament-teams-c081] TEST_DATABASE_URL absente : tests PostgreSQL SKIPPÉS, C081 NON prouvé sur SQL réel.");

describe.skipIf(!TEST_DATABASE_URL)("C081 : poule de 5 équipes, plusieurs comptes, PostgreSQL isolé", () => {
  let db: import("@prisma/client").PrismaClient;
  let tt: typeof import("./tournament-teams");
  let read: typeof import("./tournament-teams-read");
  let teams: typeof import("./community-teams");
  const ids: Record<string, string> = {};
  const H = 3_600_000;
  const LETTERS = ["A", "B", "C", "D", "E"] as const;
  // Capitaine courant de chaque équipe d'origine (la passation en cours de tournoi le change).
  const captain: Record<string, string> = {};

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    tt = await import("./tournament-teams");
    read = await import("./tournament-teams-read");
    teams = await import("./community-teams");
  });
  afterAll(async () => { await db?.$disconnect(); vi.unstubAllEnvs(); });

  beforeEach(async () => {
    awardXp.mockReset();
    postToCommunity.mockReset().mockResolvedValue({ ok: true });
    vi.stubEnv("TOURNAMENT_TEAMS_ENABLED", "true");
    vi.stubEnv("TOURNAMENT_SCORES_ENABLED", "");
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "");
    await db.$executeRawUnsafe(
      `TRUNCATE "SensitiveOperationLog", "NotificationDelivery", "NotificationEvent", "TournamentMatchReport", "TournamentTeamEntry", "TournamentTeamSettings", "TournamentMatch", "TournamentTeamMember", "TournamentTeam", "TournamentParticipant", "Tournament", "CommunityTeamRecruiter", "CommunityTeamMember", "CommunityTeam", "Membership", "Game", "User", "Community" CASCADE`
    );
    ids.community = (await db.community.create({ data: { slug: "tower-c081", name: "The Tower", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    const names = ["org", "outsider", ...LETTERS.flatMap((letter) => [`${letter.toLowerCase()}1`, `${letter.toLowerCase()}2`])];
    for (const name of names) {
      ids[name] = (await db.user.create({ data: { discordId: `c081-${name}`, discordName: name } })).id;
      await db.membership.create({ data: { userId: ids[name], communityId: ids.community, status: "ACTIVE", joinedAt: new Date(Date.now() - 30 * 24 * H) } });
    }
    ids.game = (await db.game.create({ data: { name: "Deadlock", source: "MANUAL", addedById: ids.org } })).id;
    for (const letter of LETTERS) {
      const lower = letter.toLowerCase();
      await teams.createCommunityTeam({ userId: ids[`${lower}1`], communityId: ids.community, gameId: ids.game, name: `Équipe ${letter}`, description: "Une équipe de tournoi sérieuse.", platform: "PC", maxMembers: 4 });
      ids[`team${letter}`] = (await db.communityTeam.findFirstOrThrow({ where: { name: `Équipe ${letter}` } })).id;
      await teams.joinCommunityTeam(ids[`${lower}2`], ids.community, ids[`team${letter}`]);
      captain[ids[`team${letter}`]] = ids[`${lower}1`];
    }
  });

  /** Crée, remplit (5 capitaines) et lance : renvoie les matchs, les équipes du tirage et l'instant de lancement. */
  async function launchPoule() {
    const created = await tt.createTeamTournament(ids.org, ids.community, { name: "Coupe C081", gameId: ids.game, maxTeams: 8, isPrivate: false, registrationClosesAt: null });
    if (created.result !== "created") throw new Error(created.result);
    ids.tournament = created.tournamentId;
    for (const letter of LETTERS) {
      expect(await tt.enterTeamInTournament(captain[ids[`team${letter}`]], ids.community, { tournamentId: ids.tournament, teamId: ids[`team${letter}`] })).toBe("registered");
    }
    const before = Date.now();
    expect(await tt.launchTeamTournament(ids.org, ids.community, ids.tournament)).toBe("launched");
    const launchedAt = (before + Date.now()) / 2;
    const matches = await db.tournamentMatch.findMany({ where: { tournamentId: ids.tournament }, orderBy: [{ round: "asc" }, { position: "asc" }] });
    const bracketTeams = await db.tournamentTeam.findMany({ where: { tournamentId: ids.tournament }, orderBy: { position: "asc" } });
    const entries = await db.tournamentTeamEntry.findMany({ where: { tournamentId: ids.tournament }, select: { tournamentTeamId: true, teamId: true } });
    const originOf = (tournamentTeamId: string) => entries.find((entry) => entry.tournamentTeamId === tournamentTeamId)!.teamId;
    return { matches, bracketTeams, launchedAt, originOf, byPosition: (position: number) => bracketTeams[position - 1].id };
  }

  /** Avance l'horloge de `hours` heures en reculant toutes les dates stockées du tournoi. */
  async function advance(hours: number) {
    await db.$executeRawUnsafe(`UPDATE "TournamentMatch" SET "scheduledAt" = "scheduledAt" - interval '${hours} hours' WHERE "tournamentId" = '${ids.tournament}'`);
    await db.$executeRawUnsafe(`UPDATE "TournamentMatchReport" SET "createdAt" = "createdAt" - interval '${hours} hours' WHERE "matchId" IN (SELECT id FROM "TournamentMatch" WHERE "tournamentId" = '${ids.tournament}')`);
  }

  // Résultat voulu de chaque paire (clé « i-j », i < j = positions du tirage) : le gagnant est une position.
  // Classement visé : T2 (3), T1 (3), T3 (2), T5 (1), T4 (1). Deux égalités tranchées par la confrontation directe, À L'ENCONTRE du tirage.
  const WINNER: Record<string, number> = { "1-2": 2, "1-3": 1, "1-4": 1, "1-5": 1, "2-3": 2, "2-4": 4, "2-5": 2, "3-4": 3, "3-5": 3, "4-5": 5 };

  it("scénario complet : 5 équipes, 10 matchs en 5 journées, désaccord arbitré à 24 h, repli de 48 h par journée, classement, départage, podium, XP", async () => {
    const { matches, bracketTeams, launchedAt, originOf, byPosition } = await launchPoule();
    const positionOf = new Map(bracketTeams.map((team) => [team.id, team.position]));
    const winnerOf = (m: (typeof matches)[number]) => {
      const [i, j] = [positionOf.get(m.team1Id!)!, positionOf.get(m.team2Id!)!].sort();
      return byPosition(WINNER[`${i}-${j}`]);
    };
    const captainOf = (tournamentTeamId: string) => captain[originOf(tournamentTeamId)];
    const day = (round: number) => matches.filter((m) => m.round === round);
    const report = (m: (typeof matches)[number], side: 1 | 2, winner: string) =>
      tt.submitMatchReport(captainOf(side === 1 ? m.team1Id! : m.team2Id!), ids.community, { matchId: m.id, winnerTeamId: winner });
    const agree = async (m: (typeof matches)[number]) => {
      expect(await report(m, 1, winnerOf(m))).toBe("waiting");
      expect(await report(m, 2, winnerOf(m))).toBe("confirmed");
    };
    const lastReportAt = async (m: (typeof matches)[number]) =>
      (await db.tournamentMatchReport.findMany({ where: { matchId: m.id }, select: { createdAt: true } })).reduce((max, r) => Math.max(max, r.createdAt.getTime()), 0);
    const arbitrate = (m: (typeof matches)[number], at: number, userId = ids.org) =>
      tt.resolveMatchByReferee(userId, ids.community, { matchId: m.id, winnerTeamId: winnerOf(m) }, new Date(at));

    // ── Lancement : 10 matchs, 5 journées de 2, chaque paire une fois, 4 matchs par équipe, une équipe au repos par journée.
    expect(matches).toHaveLength(10);
    expect(matches.map((m) => m.round)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    expect(new Set(matches.map((m) => [m.team1Id, m.team2Id].sort().join("|"))).size).toBe(10);
    for (const team of bracketTeams) expect(matches.filter((m) => m.team1Id === team.id || m.team2Id === team.id)).toHaveLength(4);
    const opening = await read.getTeamTournamentView(ids.org, ids.community, ids.tournament);
    expect([...(opening?.roundRobin?.restingByRound.keys() ?? [])].sort()).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(opening?.roundRobin?.restingByRound.values()).size).toBe(5);
    for (const round of [1, 2, 3, 4, 5]) {
      const playing = day(round).flatMap((m) => [m.team1Id, m.team2Id]);
      expect(new Set(playing).size).toBe(4);
      expect(playing).not.toContain(opening?.roundRobin?.restingByRound.get(round));
    }
    // Journée d : ouverture à lancement + (d − 1) × 48 h (instants réels).
    for (const m of matches) expect(Math.abs(m.scheduledAt!.getTime() - (launchedAt + (m.round - 1) * 48 * H))).toBeLessThan(5 * 60_000);
    const open5 = day(5)[1].scheduledAt!.getTime();

    // ── Journée 5 pas ouverte : ni déclaration, ni arbitrage à lancement + 48 h ; arbitrable seulement à lancement + 4 × W + 48 h.
    expect(await report(day(5)[1], 1, winnerOf(day(5)[1]))).toBe("not_open");
    expect(await arbitrate(day(5)[1], launchedAt + 48 * H)).toBe("too_early");
    expect(await arbitrate(day(5)[1], open5 + 48 * H - 1)).toBe("too_early");

    // ── Journée 1. Un non-capitaine, le second membre d'une équipe et un étranger ne peuvent rien déclarer.
    const [d1a, d1b] = day(1);
    const memberOfTeam1 = ids[`${originLetter(originOf(d1a.team1Id!)).toLowerCase()}2`];
    expect(await tt.submitMatchReport(ids.outsider, ids.community, { matchId: d1a.id, winnerTeamId: winnerOf(d1a) })).toBe("forbidden");
    expect(await tt.submitMatchReport(memberOfTeam1, ids.community, { matchId: d1a.id, winnerTeamId: winnerOf(d1a) })).toBe("forbidden");
    await agree(d1a);
    expect(await db.tournamentMatch.findUniqueOrThrow({ where: { id: d1a.id } })).toMatchObject({ winnerTeamId: winnerOf(d1a) });
    // Désaccord : chaque capitaine déclare un gagnant différent.
    const loser = d1b.team1Id === winnerOf(d1b) ? d1b.team2Id! : d1b.team1Id!;
    expect(await report(d1b, 1, d1b.team1Id!)).toBe("waiting");
    expect(await report(d1b, 2, d1b.team2Id!)).toBe("disputed");
    expect(await db.tournamentMatch.findUniqueOrThrow({ where: { id: d1b.id } })).toMatchObject({ completedAt: null, winnerTeamId: null });
    const disputeAt = await lastReportAt(d1b);
    // Arbitre : seulement l'organisateur (ni un capitaine, ni un étranger) ; pas avant 24 h après la DERNIÈRE déclaration.
    expect(await arbitrate(d1b, disputeAt + 25 * H, captainOf(d1b.team1Id!))).toBe("forbidden");
    expect(await arbitrate(d1b, disputeAt + 25 * H, ids.outsider)).toBe("forbidden");
    expect(await arbitrate(d1b, disputeAt + 24 * H - 1)).toBe("too_early");
    expect(await tt.resolveMatchByReferee(ids.org, ids.community, { matchId: d1b.id, winnerTeamId: "inconnue" }, new Date(disputeAt + 24 * H))).toBe("invalid_winner");
    expect(await arbitrate(d1b, disputeAt + 24 * H)).toBe("resolved");
    expect((await db.tournamentMatch.findUniqueOrThrow({ where: { id: d1b.id } })).winnerTeamId).toBe(winnerOf(d1b));
    expect(loser).not.toBe(winnerOf(d1b));
    expect(await arbitrate(d1b, disputeAt + 24 * H)).toBe("already_decided");

    // ── Journée 2 (ouverte à lancement + 48 h) : avant, personne ne déclare ; ensuite, repli de 48 h depuis l'ouverture de SA journée.
    const [d2a, d2b] = day(2);
    expect(await report(d2a, 1, winnerOf(d2a))).toBe("not_open");
    expect(await arbitrate(d2a, d2a.scheduledAt!.getTime() + 48 * H - 1)).toBe("too_early");
    await advance(48);
    await agree(d2b);
    const open2 = (await db.tournamentMatch.findUniqueOrThrow({ where: { id: d2a.id } })).scheduledAt!.getTime();
    expect(await arbitrate(d2a, open2 + 48 * H - 1)).toBe("too_early");
    expect(await arbitrate(d2a, open2 + 48 * H)).toBe("resolved");

    // ── Passation de capitaine à 14 jours (D8) : le capitaine d'une équipe du tournoi est inactif ; le membre le plus ancien reprend.
    const { transferInactiveCommunityTeamCaptains } = await import("./community-team-handover");
    // Équipe qui joue la journée 3 (pas celle au repos) : sa passation change le capitaine qui déclare.
    const handoverTeam = originOf(day(3)[0].team1Id!);
    const successor = ids[`${originLetter(handoverTeam).toLowerCase()}2`];
    await db.communityTeam.update({ where: { id: handoverTeam }, data: { captainLastActivityAt: new Date(Date.now() - 15 * 24 * H) } });
    expect(await transferInactiveCommunityTeamCaptains(new Date(), true)).toMatchObject({ eligible: 1, transferred: 0 });
    expect(await db.sensitiveOperationLog.count({ where: { action: "team.captain_handover" } })).toBe(0);
    expect(await transferInactiveCommunityTeamCaptains(new Date(), false)).toMatchObject({ eligible: 1, transferred: 1 });
    expect(await transferInactiveCommunityTeamCaptains(new Date(), false)).toMatchObject({ transferred: 0 });
    expect((await db.communityTeam.findUniqueOrThrow({ where: { id: handoverTeam } })).captainId).toBe(successor);
    expect(await db.sensitiveOperationLog.findMany({ where: { action: "team.captain_handover" }, select: { actorId: true, target: true, communityRef: true, outcome: true } }))
      .toEqual([{ actorId: null, target: handoverTeam, communityRef: ids.community, outcome: `oldest_member:${successor}` }]);
    const oldCaptain = captain[handoverTeam];
    captain[handoverTeam] = successor;

    // ── Journée 3 : un seul capitaine déclare ; l'arbitre tranche 24 h après cette déclaration (la dernière), pas avant.
    await advance(48);
    const [d3a, d3b] = day(3);
    // L'ancien capitaine de l'équipe E n'a plus la main ; le nouveau déclare normalement.
    const eMatch = [d3a, d3b].find((m) => [m.team1Id, m.team2Id].some((id) => id && originOf(id) === handoverTeam))!;
    expect(eMatch).toBe(d3a);
    {
      const eIsTeam1 = originOf(eMatch.team1Id!) === handoverTeam;
      expect(await tt.submitMatchReport(oldCaptain, ids.community, { matchId: eMatch.id, winnerTeamId: winnerOf(eMatch) })).toBe("forbidden");
      expect(await report(eMatch, eIsTeam1 ? 1 : 2, winnerOf(eMatch))).toBe("waiting");
      const eAt = await lastReportAt(eMatch);
      expect(await arbitrate(eMatch, eAt + 24 * H - 1)).toBe("too_early");
      expect(await arbitrate(eMatch, eAt + 24 * H)).toBe("resolved");
    }
    for (const m of [d3a, d3b].filter((x) => x !== eMatch)) await agree(m);

    // ── Journée 4 : tout le monde déclare.
    await advance(48);
    for (const m of day(4)) await agree(m);
    expect(await db.tournament.findUniqueOrThrow({ where: { id: ids.tournament } })).toMatchObject({ status: "IN_PROGRESS", championTeamId: null });
    expect(awardXp).not.toHaveBeenCalled();

    // ── Journée 5 : un match confirmé ; le dernier sans aucune déclaration est tranché au repli de 48 h de SA journée (10e match).
    await advance(48);
    const [d5a, d5b] = day(5);
    await agree(d5a);
    const open5Now = (await db.tournamentMatch.findUniqueOrThrow({ where: { id: d5b.id } })).scheduledAt!.getTime();
    expect(await arbitrate(d5b, open5Now + 48 * H - 1)).toBe("too_early");
    expect(await db.tournament.findUniqueOrThrow({ where: { id: ids.tournament } })).toMatchObject({ status: "IN_PROGRESS" });
    expect(await arbitrate(d5b, open5Now + 48 * H)).toBe("resolved");

    // ── Classement : T2 (3 victoires), T1 (3), T3 (2), T5 (1), T4 (1). Départage par confrontation directe contre l'ordre du tirage.
    const done = await db.tournament.findUniqueOrThrow({ where: { id: ids.tournament } });
    expect(done).toMatchObject({ status: "DONE", championTeamId: byPosition(2) });
    const view = await read.getTeamTournamentView(ids.org, ids.community, ids.tournament);
    expect(view?.roundRobin?.standings.map((row) => [row.rank, row.teamId, row.wins])).toEqual([
      [1, byPosition(2), 3], [2, byPosition(1), 3], [3, byPosition(3), 2], [4, byPosition(5), 1], [5, byPosition(4), 1],
    ]);
    expect(await db.tournamentMatch.count({ where: { tournamentId: ids.tournament, completedAt: { not: null } } })).toBe(10);

    // ── Podium à quatre places : 1er 200, 2e 100, 3e et 4e 50 (demi-finalistes), 5e rien ; un seul gain par membre.
    const membersOf = async (position: number) => (await db.tournamentTeamMember.findMany({ where: { teamId: byPosition(position) }, select: { userId: true } })).map((m) => m.userId);
    const awards = new Map<string, { place: string; amount: number }>();
    for (const call of awardXp.mock.calls) {
      expect(call[1]).toBe(ids.community);
      expect(call[2]).toBe("TOURNAMENT_RESULT");
      expect(awards.has(call[0] as string)).toBe(false);
      awards.set(call[0] as string, { place: String(call[3]).split(":")[1], amount: call[4] as number });
    }
    const expected: [number, string, number | null][] = [[2, "1st", 200], [1, "2nd", 100], [3, "semi", 50], [5, "semi", 50], [4, "", null]];
    for (const [position, place, amount] of expected) {
      for (const userId of await membersOf(position)) {
        if (amount === null) expect(awards.has(userId)).toBe(false);
        else expect(awards.get(userId)).toEqual({ place, amount });
      }
    }
    expect(awards.size).toBe(8);
    // Aucun compte hors tournoi n'est récompensé.
    for (const outsider of [ids.org, ids.outsider]) expect(awards.has(outsider)).toBe(false);
  });

  function originLetter(teamId: string) {
    return LETTERS.find((letter) => ids[`team${letter}`] === teamId)!;
  }

  it("passation de capitaine : journalisée une seule fois, la simulation n'écrit rien, avant 14 jours rien ne bouge", async () => {
    const { transferInactiveCommunityTeamCaptains } = await import("./community-team-handover");
    await db.communityTeam.update({ where: { id: ids.teamA }, data: { captainLastActivityAt: new Date(Date.now() - 13 * 24 * H) } });
    expect(await transferInactiveCommunityTeamCaptains(new Date(), false)).toMatchObject({ transferred: 0 });
    expect(await db.sensitiveOperationLog.count({ where: { action: "team.captain_handover" } })).toBe(0);
    await db.communityTeam.update({ where: { id: ids.teamA }, data: { captainLastActivityAt: new Date(Date.now() - 15 * 24 * H) } });
    expect(await transferInactiveCommunityTeamCaptains(new Date(), true)).toMatchObject({ eligible: 1, transferred: 0 });
    expect(await db.sensitiveOperationLog.count({ where: { action: "team.captain_handover" } })).toBe(0);
    expect(await transferInactiveCommunityTeamCaptains(new Date(), false)).toMatchObject({ transferred: 1 });
    expect(await db.sensitiveOperationLog.findMany({ where: { action: "team.captain_handover" }, select: { outcome: true } })).toEqual([{ outcome: `oldest_member:${ids.a2}` }]);
  });
});
