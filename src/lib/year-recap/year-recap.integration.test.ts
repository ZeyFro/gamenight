import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { V6YearRecap } from "@/components/v6/V6YearRecap";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const queries = vi.hoisted(() => ({ seen: [] as string[], afterSessionRead: null as null | (() => Promise<void>) }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} };
  const client = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL, log: [{ emit: "event", level: "query" }] });
  client.$on("query", (event) => { queries.seen.push(event.query); });
  return { prisma: client.$extends({
    query: { session: { async findMany({ args, query }) {
      const rows = await query(args);
      const hook = queries.afterSessionRead;
      if (hook) {
        queries.afterSessionRead = null;
        await hook();
      }
      return rows;
    } } },
  }) };
});

if (!TEST_DATABASE_URL) console.warn("[bilan-annuel] Postgres local absent : intégrations SKIPPÉES.");

const NOW = new Date("2026-12-20T12:00:00Z");
const WITNESS = "SELECT 'témoin'";

describe.skipIf(!TEST_DATABASE_URL)("bilan de l'année (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./service");
  let communityId: string;
  let otherId: string;
  let me: string;
  let pal: string;
  let gameId: string;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./service");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { queries.afterSessionRead = null; vi.unstubAllEnvs(); });
  beforeEach(async () => {
    for (const name of ["YEAR_RECAP_ENABLED", "V6_ENABLED", "NEW_DESIGN_ENABLED", "TOWER_CHALLENGES_ENABLED", "TCG_ENABLED", "PROFILE_VISIBILITY_ENABLED"]) vi.stubEnv(name, "true");
    await db.$executeRawUnsafe('TRUNCATE "Community", "User", "Game", "Card" CASCADE');
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    communityId = (await db.community.create({ data: { slug: "default", name: "Les Potes", status: "ACTIVE", towerChallengesEnabled: true } })).id;
    otherId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE", towerChallengesEnabled: true } })).id;
    me = await member("moi");
    pal = await member("pote");
    gameId = (await db.game.create({ data: { name: "Portal", source: "MANUAL", addedById: me } })).id;
  }, 30_000);

  async function member(name: string, status: "ACTIVE" | "REMOVED" = "ACTIVE", cid = communityId) {
    const { id: userId } = await db.user.create({ data: { discordId: `bilan-${name}`, discordName: name, discordAvatar: "https://cdn.discordapp.com/a.png" } });
    await db.membership.create({ data: { communityId: cid, userId, status } });
    return userId;
  }
  async function night(date: string, players: string[], data: { status?: "DONE" | "CANCELLED"; cid?: string | null; visibility?: "PRIVATE"; game?: string } = {}) {
    const cid = data.cid === undefined ? communityId : data.cid;
    const { id } = await db.session.create({ data: { date: new Date(date), status: data.status ?? "DONE", decidedGameId: data.game ?? gameId, visibility: data.visibility, createdById: players[0], communityId: cid } });
    await db.xpEvent.createMany({ data: players.map((userId) => ({ communityId: cid ?? communityId, userId, reason: "PARTICIPATE" as const, sourceId: id, amount: 20, createdAt: new Date(date) })) });
    return id;
  }
  async function mine(year = 2026, userId = me, now = NOW) {
    const data = await svc.getYearRecap({ userId, communityId }, "moi", year, now);
    if (data?.view !== "moi") throw new Error("bilan refusé");
    return data.recap;
  }
  async function server(userId = me, year = 2026) {
    const data = await svc.getYearRecap({ userId, communityId }, "serveur", year, NOW);
    if (data?.view !== "serveur") throw new Error("bilan refusé");
    return data.recap;
  }

  /**
   * Requêtes SQL de `read`. Prisma annonce chaque requête après coup, dans l'ordre, parfois une fois la réponse rendue : une requête témoin,
   * attendue avant ET après, garantit que rien n'est en route. `SELECT 1` est la vérification par Prisma d'une connexion restée inactive :
   * leur nombre dépend de la charge de la machine, jamais du bilan.
   */
  async function queriesOf(read: () => Promise<unknown>) {
    await drain();
    queries.seen.length = 0;
    await read();
    await drain();
    return queries.seen.filter((sql) => sql !== "SELECT 1" && sql !== WITNESS).length;
  }
  async function drain() {
    const before = queries.seen.filter((sql) => sql === WITNESS).length;
    await db.$queryRawUnsafe(WITNESS);
    await vi.waitFor(() => expect(queries.seen.filter((sql) => sql === WITNESS).length).toBeGreaterThan(before), { timeout: 5_000, interval: 5 });
  }

  it("éteint, ancien membre, autre serveur, année hors liste : rien", async () => {
    await night("2026-05-01T21:00:00Z", [me]);
    const ask = (userId = me, year?: number, cid = communityId) => svc.getYearRecap({ userId, communityId: cid }, "serveur", year, NOW);
    expect(await ask(await member("parti", "REMOVED"))).toBeNull();
    expect(await ask(me, undefined, otherId)).toBeNull();
    expect(await ask(me, 2027)).toBeNull();
    expect(await ask(me, 2025)).toBeNull();
    expect(await ask()).toMatchObject({ year: 2026, years: [2026], community: "Les Potes" });
    vi.stubEnv("YEAR_RECAP_ENABLED", "");
    expect(await queriesOf(async () => expect(await ask()).toBeNull())).toBe(0);
  });

  it("nouveau membre : bilan vide, l'année en cours seule", async () => {
    expect(await svc.getYearRecap({ userId: me, communityId }, "moi", undefined, NOW)).toMatchObject({ years: [2026], year: 2026, recap: null });
    expect(await server()).toBeNull();
  });

  it("compte les soirées terminées de l'année de Paris, historiques comprises ; ni annulée, ni absence, ni autre serveur", async () => {
    await night("2026-01-01T00:00:00Z", [me, pal]);
    await night("2026-12-31T23:30:00Z", [me], { cid: null });
    await night("2025-12-31T23:59:00Z", [me]);
    await night("2026-06-01T21:00:00Z", [me], { status: "CANCELLED" });
    await night("2026-06-02T21:00:00Z", [me], { cid: otherId });
    const missed = await night("2026-06-03T21:00:00Z", [me, pal]);
    await db.sessionAttendance.createMany({ data: [{ sessionId: missed, communityId, userId: me, present: false }, { sessionId: missed, communityId, userId: pal, present: true }] });
    expect(await mine()).toMatchObject({ nights: 2, games: [{ name: "Portal", nights: 2 }], companions: [{ id: pal, nights: 1 }], moments: { biggest: 2 } });
    expect((await mine(2025))?.nights).toBe(1);
    // La seule soirée sans moi n'est pas comptée ; à trois, elles le sont.
    expect(await server()).toBeNull();
    for (const day of ["04", "05"]) await night(`2026-06-${day}T21:00:00Z`, [pal]);
    expect(await server()).toMatchObject({ nights: 5 });
  });

  it("une soirée effacée ne reste que par son résultat, sans ses autres joueurs", async () => {
    const at = new Date("2026-02-01T21:00:00Z");
    await db.sessionResult.createMany({ data: [me, pal].map((userId, index) => ({ communityId, userId, placement: index + 1, gameId, gameName: "Portal", sessionDate: at })) });
    expect(await mine()).toMatchObject({ nights: 1, wins: 1, companions: [], moments: { biggest: null } });
    // Une seule soirée : le serveur ne dit rien.
    expect(await server()).toBeNull();
  });

  it("A68 : la purge conserve les soirées DONE 12 mois, sans les annulées, ni double compte avec les résultats", async () => {
    const date = "2026-02-01T21:00:00Z";
    const withResult = await night(date, [me, pal]);
    // Deux soirées distinctes, même date et jeu : ne jamais les fusionner.
    const withAttendance = await night(date, [pal]);
    await db.sessionAttendance.create({ data: { sessionId: withAttendance, communityId, userId: me, present: true } });
    const withoutResult = await night("2026-02-03T21:00:00Z", [me, pal]);
    const cancelled = await night("2026-02-04T21:00:00Z", [me, pal], { status: "CANCELLED" });
    const ids = [withResult, withAttendance, withoutResult, cancelled];
    await db.session.updateMany({ where: { id: { in: ids } }, data: { superlativeVotingClosed: true, announceViaBot: false } });
    await db.sessionResult.create({
      data: { sessionId: withResult, communityId, userId: me, placement: 1, gameId, gameName: "Portal", sessionDate: new Date(date) },
    });
    const before = await mine();
    const beforeServer = await server();
    expect(before).toMatchObject({ nights: 3, wins: 1, companions: [{ id: pal, nights: 3 }] });
    expect(beforeServer).toMatchObject({ nights: 3 });
    const { purgeEligibleSessionsBatch, purgeExpiredYearRecapBatch } = await import("@/lib/retention");
    expect((await purgeEligibleSessionsBatch({ dryRun: true, now: NOW })).purgedSessionIds.sort()).toEqual([...ids].sort());
    expect(await db.yearRecapParticipation.count()).toBe(0);
    const report = await purgeEligibleSessionsBatch({ dryRun: false, now: NOW });
    expect(report.purgedSessionIds.sort()).toEqual([...ids].sort());
    expect(await db.session.count({ where: { id: { in: ids } } })).toBe(0);
    expect(await db.yearRecapParticipation.count()).toBe(6);
    expect(await db.yearRecapParticipation.count({ where: { sessionKey: cancelled } })).toBe(0);
    expect(await mine()).toEqual(before);
    expect(await server()).toEqual(beforeServer);
    expect(await db.xpEvent.count({ where: { communityId, reason: "PARTICIPATE", sourceId: { in: ids } } })).toBe(7);
    expect(await db.sessionAttendance.findFirstOrThrow({ where: { communityId, userId: me } })).toMatchObject({ sessionId: null, present: true });
    expect((await db.sessionResult.findFirstOrThrow({ where: { userId: me } })).yearRecapArchived).toBe(true);
    // À échéance, le calcul ignore déjà les résumés, même si le cron est arrêté.
    const expiredNow = new Date("2027-03-01T12:00:00Z");
    expect(await mine(2026, me, expiredNow)).toMatchObject({ nights: 1, wins: 1, companions: [] }); // seul le résultat historique
    expect(await purgeExpiredYearRecapBatch({ dryRun: true, now: expiredNow })).toBe(6);
    expect(await db.yearRecapParticipation.count()).toBe(6);
    expect(await purgeExpiredYearRecapBatch({ dryRun: false, now: expiredNow })).toBe(6);
    expect(await db.yearRecapParticipation.count()).toBe(0);
  });

  it("A68 : échéance du 29 février à l'heure exacte et purge bloquée en lecture seule", async () => {
    const feb28 = await night("2024-02-28T22:00:00Z", [me, pal]);
    const leap = await night("2024-02-29T21:00:00Z", [me, pal]);
    await db.session.updateMany({ where: { id: { in: [feb28, leap] } }, data: { superlativeVotingClosed: true, announceViaBot: false } });
    await db.sessionResult.create({ data: { sessionId: leap, communityId, userId: me, placement: 1, gameId, gameName: "Portal", sessionDate: new Date("2024-02-29T21:00:00Z") } });
    const { purgeEligibleSessionsBatch, purgeExpiredYearRecapBatch } = await import("@/lib/retention");
    await purgeEligibleSessionsBatch({ dryRun: false, now: new Date("2025-01-15T12:00:00Z") });
    expect(await db.yearRecapParticipation.count()).toBe(4);
    // Le service reçoit un instant UTC ; les soirées et la purge utilisent l'heure murale.
    expect(await mine(2024, me, new Date("2025-02-28T19:59:59.999Z"))).toMatchObject({ nights: 2, companions: [{ id: pal, nights: 2 }] });
    expect(await mine(2024, me, new Date("2025-02-28T20:00:00Z"))).toMatchObject({ nights: 2, companions: [{ id: pal, nights: 1 }] });
    const at = new Date("2025-02-28T21:00:00Z");
    expect(await purgeExpiredYearRecapBatch({ dryRun: true, now: at })).toBe(2);
    vi.stubEnv("READ_ONLY_MODE", "true");
    expect(await purgeExpiredYearRecapBatch({ dryRun: false, now: at })).toBe(0);
    expect(await db.yearRecapParticipation.count()).toBe(4);
    vi.stubEnv("READ_ONLY_MODE", "false");
    expect(await purgeExpiredYearRecapBatch({ dryRun: false, now: at })).toBe(2);
    expect(await db.yearRecapParticipation.count()).toBe(2);
    expect(await purgeExpiredYearRecapBatch({ dryRun: false, now: new Date("2025-02-28T22:00:00Z") })).toBe(2);
  });

  it("A68 : une purge concurrente entre les lectures de Session et SessionResult ne double pas la soirée", async () => {
    const date = "2024-02-01T21:00:00Z";
    const id = await night(date, [me, pal]);
    await db.sessionResult.create({ data: { sessionId: id, communityId, userId: me, placement: 1, gameId, gameName: "Portal", sessionDate: new Date(date) } });
    // Connexion distincte : la ligne est réellement effacée après la lecture des sessions.
    queries.afterSessionRead = async () => { await db.session.delete({ where: { id } }); };
    await drain();
    queries.seen.length = 0;
    expect(await mine(2024)).toMatchObject({ nights: 1, companions: [{ id: pal, nights: 1 }] });
    expect(queries.afterSessionRead).toBeNull();
    expect(await db.session.count({ where: { id } })).toBe(0);
    await drain();
    expect(queries.seen.some((sql) => sql.includes("ISOLATION LEVEL REPEATABLE READ"))).toBe(true);
    expect(await mine(2024)).toMatchObject({ nights: 1, companions: [] });
  });

  it("A68 : un ancien membre anonymisé n'est jamais réarchivé et une soirée trop ancienne reste hors archive", async () => {
    const gone = await member("archive-efface");
    const within = await night("2026-02-01T21:00:00Z", [me, gone]);
    const old = await night("2025-01-01T21:00:00Z", [me, gone]);
    await db.user.update({ where: { id: gone }, data: { discordId: `deleted:${gone}`, discordName: "Ancien membre" } });
    await db.session.updateMany({ where: { id: { in: [within, old] } }, data: { superlativeVotingClosed: true, announceViaBot: false } });
    const { purgeEligibleSessionsBatch } = await import("@/lib/retention");
    expect((await purgeEligibleSessionsBatch({ dryRun: false, now: NOW })).purgedSessionIds.sort()).toEqual([within, old].sort());
    expect(await db.yearRecapParticipation.findMany({ select: { sessionKey: true, userId: true } })).toEqual([{ sessionKey: within, userId: me }]);
  });

  it("A68 : archive et confidentialité, même date et jeu dans un autre serveur", async () => {
    const hidden = await member("archive-masque");
    const viewer = await member("archive-absent");
    await db.userProfileVisibility.create({ data: { userId: hidden, visibility: "HIDDEN" } });
    const ids = [];
    for (const day of ["01", "02", "03"]) ids.push(await night(`2026-04-${day}T21:00:00Z`, [me, pal, hidden], { visibility: "PRIVATE" }));
    const foreign = await night("2026-04-01T21:00:00Z", [me, pal], { cid: otherId, visibility: "PRIVATE" });
    await db.session.updateMany({ where: { id: { in: [...ids, foreign] } }, data: { superlativeVotingClosed: true, announceViaBot: false } });
    const beforePlayer = await mine();
    const beforeServer = await server(viewer);
    expect(beforePlayer).toMatchObject({ nights: 3, companions: [{ id: pal, nights: 3 }] });
    const { purgeEligibleSessionsBatch } = await import("@/lib/retention");
    await purgeEligibleSessionsBatch({ dryRun: false, now: NOW });
    expect(await mine()).toEqual(beforePlayer);
    expect(await server(viewer)).toEqual(beforeServer);
    expect((await mine(2026, hidden))?.nights).toBe(3);
  });

  it("profil masqué, ancien membre et pseudo filtré : absents ou masqués, chez les autres comme sur le serveur", async () => {
    const hidden = await member("cachottier");
    const gone = await member("parti", "REMOVED");
    const rude = await member("connard69");
    await db.userProfileVisibility.create({ data: { userId: hidden, visibility: "HIDDEN" } });
    await night("2026-03-01T21:00:00Z", [me, hidden, gone, rude]);
    for (const day of ["03", "04"]) await night(`2026-03-${day}T21:00:00Z`, [me, rude]);
    await night("2026-03-02T21:00:00Z", [hidden]);
    await db.towerChallengeProgress.create({ data: { communityId, userId: hidden, floorsClimbed: 3 } });
    const [recap, all] = [await mine(), await server()];
    expect(recap).toMatchObject({ nights: 3, companions: [{ id: rude, name: "Pseudo masqué", avatar: null }], moments: { biggest: 2 } });
    // À égalité de soirées, le tri se fait par nom affiché.
    expect(all).toMatchObject({ nights: 3, regulars: [{ id: me }, { id: rude }], viewerHidden: false });
    expect(JSON.stringify([recap, all])).not.toMatch(/cachottier|parti|connard/);
    // Le joueur masqué garde son propre bilan.
    expect(await mine(2026, hidden)).toMatchObject({ nights: 2 });
    for (const day of ["05", "06"]) await night(`2026-03-${day}T21:00:00Z`, [me, rude]);
    expect(await server(hidden)).toMatchObject({ nights: 5, viewerHidden: true });
  });

  it("un superlatif appartient à l'année de sa soirée, pas à celle de la fin du vote", async () => {
    const { id: categoryId } = await db.superlativeCategory.create({ data: { name: "Le rire", icon: "😂", modifiedById: me } });
    await night("2025-12-31T21:00:00Z", [me]);
    const award = (sessionDate: string | null, createdAt: string) => db.superlativeAward.create({ data: { communityId, categoryId, winnerUserId: me, voteCount: 1, sessionDate: sessionDate && new Date(sessionDate), createdAt: new Date(createdAt) } });
    await award("2025-12-31T21:00:00Z", "2026-01-01T10:00:00Z");
    expect(await mine(2026)).toBeNull();
    expect((await mine(2025))?.superlatives).toMatchObject([{ name: "Le rire", count: 1 }]);
    await award(null, "2026-01-01T10:00:00Z"); // Date de soirée inconnue : fin du vote.
    expect((await mine(2026))?.superlatives).toMatchObject([{ count: 1 }]);
  });

  it("une soirée privée ne se devine pas depuis le bilan du serveur", async () => {
    const c = await member("tiers");
    const secret = (await db.game.create({ data: { name: "Jeu secret", source: "MANUAL", addedById: me } })).id;
    await night("2026-07-01T21:00:00Z", [me, pal], { visibility: "PRIVATE", game: secret });
    expect(await server(c)).toBeNull();
    // c était aux deux autres : sans précaution, la différence désignerait la soirée privée.
    for (const day of ["02", "03"]) await night(`2026-07-${day}T21:00:00Z`, [me, pal, c], { game: secret });
    expect(await server(c)).toBeNull();
    await night("2026-08-01T21:00:00Z", [c]);
    const seen = await server(c);
    expect(seen).toMatchObject({ nights: 3, games: [], regulars: [{ id: c, nights: 3 }], moments: null });
    expect(JSON.stringify(seen)).not.toMatch(/secret|pote|moi/);
    // Trois soirées sans lui : plus aucune n'est reconnaissable.
    for (const day of ["04", "05"]) await night(`2026-07-${day}T21:00:00Z`, [me, pal], { visibility: "PRIVATE", game: secret });
    expect(await server(c)).toMatchObject({ nights: 5, games: [{ name: "Jeu secret", nights: 5 }], moments: { months: { list: [6], nights: 5 }, table: 2 } });
  });

  it("une soirée privée de plus ne change l'écran ni d'un absent, ni entre deux lecteurs", async () => {
    const [a, b, c] = [await member("a"), await member("b"), await member("c")];
    const secret = (await db.game.create({ data: { name: "Jeu secret", source: "MANUAL", addedById: me } })).id;
    /** Tout l'écran du serveur, texte à copier compris ; « (toi) » seul dépend du lecteur. */
    const page = async (userId: string) => renderToStaticMarkup(V6YearRecap({ data: (await svc.getYearRecap({ userId, communityId }, "serveur", 2026, NOW))! })).replace(" (toi)", "");
    for (const day of ["01", "02", "03"]) await night(`2026-05-${day}T21:00:00Z`, [a, b]);
    const before = await page(c);
    expect(before).toContain("Portal");
    await night("2026-06-01T21:00:00Z", [a, b], { visibility: "PRIVATE", game: secret });
    expect(await page(c)).toBe(before); // (a) entre les cartes
    await db.session.deleteMany();
    for (const day of ["01", "02", "03"]) await night(`2026-05-${day}T21:00:00Z`, [a, b, me]);
    await night("2026-06-01T21:00:00Z", [a, b], { visibility: "PRIVATE", game: secret });
    expect(await page(me)).toBe(await page(c)); // (b) entre lecteurs : l'un compte 3, l'autre 4
  });

  it("Tour, grade, badges, cartes : seulement l'année demandée, seulement les miens", async () => {
    const before = new Date("2025-12-31T22:59:00Z"); // 23 h 59 à Paris
    const start = new Date("2025-12-31T23:00:00Z"); // minuit à Paris
    const { id: definitionId } = await db.towerChallengeDefinition.create({ data: { communityId, title: "Défi", instructions: "Fais-le", rewardFloors: 2, category: "FUN", mode: "SOLO" } });
    const attempt = (userId: string, requestKey: string, rewardedAt: Date, status: "APPROVED" | "REJECTED" = "APPROVED", teamId?: string) =>
      db.towerChallengeAttempt.create({ data: { communityId, userId, teamId, definitionId, requestKey, title: "Défi", instructions: "Fais-le", rewardFloors: 2, assignedAt: rewardedAt, expiresAt: new Date(rewardedAt.getTime() + 48 * 3_600_000), status, ...(status === "APPROVED" ? { rewardedAt } : { rejectedAt: rewardedAt }) } });
    await attempt(me, "avant", before);
    await attempt(me, "minuit", start);
    await attempt(me, "refus", start, "REJECTED");
    await attempt(pal, "pote", start);
    // Défi d'équipe : un seul défi pour le serveur, mais chacun gagne ses étages.
    const team = await db.communityTeam.create({ data: { communityId, name: "Duo", description: "", platform: "PC", maxMembers: 2, createdById: me, captainId: me } });
    const shared = await attempt(me, "equipe", start, "APPROVED", team.id);
    await db.towerChallengeAttemptParticipant.createMany({ data: [me, pal].map((userId) => ({ communityId, attemptId: shared.id, userId, rewardedAt: start })) });
    await db.towerChallengeProgress.create({ data: { communityId, userId: me, floorsClimbed: 16 } });
    const badge = await db.badge.create({ data: { name: "Habitué", icon: "🎖️", description: "", category: "PARTICIPATION", rarity: "COMMON", criteria: {}, modifiedById: me } });
    await db.userBadge.createMany({ data: [{ communityId, userId: me, badgeId: badge.id, unlockedAt: start }, { communityId, userId: pal, badgeId: badge.id, unlockedAt: before }] });
    await db.levelUpEvent.createMany({ data: [{ communityId, userId: me, level: 4, createdAt: before }, { communityId, userId: me, level: 5, createdAt: start }] });
    await db.communityMemberStats.create({ data: { communityId, userId: me, xpLifetime: 1000 } });
    await db.xpEvent.create({ data: { communityId, userId: me, reason: "VOTE", sourceId: "ancien", amount: 2, createdAt: before } });
    const cards = await Promise.all((["COMMON", "SUMMIT", "RARE", "EPIC"] as const).map((rarity) => db.card.create({ data: { code: `c-${rarity}`, name: rarity, rarity } })));
    await db.cardInventory.createMany({ data: cards.map((card) => ({ communityId, userId: card.rarity === "SUMMIT" ? pal : me, cardId: card.id, quantity: 1, createdAt: start })) });
    await db.boosterOpening.createMany({ data: [{ communityId, userId: me, cards: [], createdAt: start }, { communityId, userId: pal, cards: [], createdAt: start }] });

    const recap = await mine();
    expect(recap).toMatchObject({
      tower: { challenges: 2, floors: 4, today: { floors: "16", rank: "Ranker" } },
      grade: { level: 5, levelUps: 1 }, badges: { count: 1, shown: [{ name: "Habitué" }] }, cards: { boosters: 1, count: 3 },
    });
    expect(recap!.cards!.best.map((card) => card.rarity)).toEqual(["EPIC", "RARE", "COMMON"]);
    // Une année passée : le grade de l'époque, jamais celui d'aujourd'hui.
    expect(await mine(2025)).toMatchObject({ tower: { challenges: 1, today: null }, grade: { level: 4, name: "Argent" }, badges: { count: 0 } });
    expect(await server()).toMatchObject({ tower: { challenges: 3, floors: 8 }, badges: 1, boosters: 2 });

    for (const name of ["TOWER_CHALLENGES_ENABLED", "TCG_ENABLED"]) vi.stubEnv(name, "");
    expect(await mine()).toMatchObject({ tower: null, cards: null });
    expect(await server()).toMatchObject({ tower: null, boosters: null });
  });

  it("le nombre de requêtes ne grandit ni avec les soirées ni avec les joueurs", async () => {
    await night("2026-04-01T21:00:00Z", [me, pal]);
    const cost = async () => [await queriesOf(mine), await queriesOf(server)];
    await cost(); // Première lecture : identifiant de la communauté par défaut mis en cache.
    const small = await cost();
    expect(Math.min(...small)).toBeGreaterThan(5); // Le compteur compte bien.
    const crowd = await Promise.all(Array.from({ length: 12 }, (_, index) => member(`joueur-${index}`)));
    for (let day = 1; day <= 20; day++) await night(`2026-04-${String(day).padStart(2, "0")}T21:00:00Z`, [me, pal, ...crowd]);
    expect(await cost()).toEqual(small);
    expect(await mine()).toMatchObject({ nights: 21 });
  });
});
