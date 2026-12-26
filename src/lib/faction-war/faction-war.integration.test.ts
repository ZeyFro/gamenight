import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ database: vi.fn() }));
// Tout accès à la base par le code testé passe par ce mandataire : un interrupteur éteint ne doit PAS y toucher.
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} };
  return { prisma: new Proxy(new Client({ datasourceUrl: TEST_DATABASE_URL }), { get(client, key) { mocks.database(key); return Reflect.get(client, key); } }) };
});

if (!TEST_DATABASE_URL) console.warn("[guerre des factions] Postgres local absent : intégrations SKIPPÉES.");

const DAY = 86_400_000;

describe.skipIf(!TEST_DATABASE_URL)("guerre des factions (Postgres local)", () => {
  let db: PrismaClient;
  let closing: typeof import("./closing");
  let service: typeof import("./service");
  let teams: typeof import("@/lib/community-teams");
  let route: typeof import("@/app/api/cron/faction-war/route");
  let rules: typeof import("./rules");
  let communityId: string;
  let otherId: string;
  let serial = 0;
  /** Guerre du mois en cours, et passage de la route deux heures après sa fin. */
  let war: import("./rules").FactionWarPeriod;
  let after: Date;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    const { PrismaClient: Client } = await import("@prisma/client");
    db = new Client({ datasourceUrl: TEST_DATABASE_URL });
    [closing, service, teams, route, rules] = await Promise.all([
      import("./closing"), import("./service"), import("@/lib/community-teams"), import("@/app/api/cron/faction-war/route"), import("./rules"),
    ]);
    war = rules.factionWarPeriod(new Date());
    after = new Date(war.endAt.getTime() + 2 * 3_600_000);
  }, 60_000);
  afterAll(async () => {
    await db?.$disconnect();
    await (await import("@/lib/prisma")).prisma.$disconnect?.();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "FactionWar", "Membership", "Community", "User" CASCADE');
    for (const name of ["COMMUNITY_ISOLATION_ENABLED", "FACTION_WAR_ENABLED", "PROFILE_VISIBILITY_ENABLED"]) vi.stubEnv(name, "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "");
    vi.stubEnv("CRON_SECRET", "secret-de-test");
    vi.stubEnv("VERCEL_ENV", "");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    otherId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    vi.clearAllMocks();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const member = async (cid = communityId) => {
    const user = await db.user.create({ data: { discordId: `faction-${++serial}`, discordName: `Joueur ${serial}` } });
    await db.membership.create({ data: { communityId: cid, userId: user.id, status: "ACTIVE" } });
    return user.id;
  };
  /** Famille de `size` membres, entrés avant la guerre. */
  const family = async (name: string, size: number, cid = communityId) => {
    const users: string[] = [];
    for (let i = 0; i < size; i++) users.push(await member(cid));
    const { id } = await db.communityTeam.create({ data: { communityId: cid, createdById: users[0], captainId: users[0], name, description: "", platform: "PC", maxMembers: 10 } });
    await db.communityTeamMember.createMany({ data: users.map((userId) => ({ communityId: cid, teamId: id, userId, joinedAt: new Date(war.startAt.getTime() - 8 * DAY) })) });
    return { id, users };
  };
  const open = (cid = communityId) => db.factionWar.create({ data: { communityId: cid, startAt: war.startAt, endAt: war.endAt, countsFrom: war.startAt } });
  /** `count` jours différents à deux soirées validées : 50 points chacun. */
  const play = (userId: string, count: number, cid = communityId) => db.xpEvent.createMany({
    data: Array.from({ length: count * 2 }, (_, i) => ({ communityId: cid, userId, reason: "SESSION_VALIDATED_BONUS" as const, sourceId: `s${++serial}`, amount: 60, createdAt: new Date(war.startAt.getTime() + Math.floor(i / 2) * DAY + 3_600_000) })),
  });
  const run = (now = after) => closing.runFactionWars(new Date(Date.now() + 60_000), now);
  const read = (userId: string, now = new Date(war.endAt.getTime() - DAY), cid = communityId) => service.readFactionWar({ userId, communityId: cid }, now);

  it("éteint : lecture, clôture et départ ne touchent pas à la guerre", async () => {
    const { id, users } = await family("Alpha", 2);
    vi.stubEnv("FACTION_WAR_ENABLED", "");
    expect(await read(users[0])).toBeNull();
    expect(await run()).toMatchObject({ communities: 0 });
    expect(mocks.database).not.toHaveBeenCalled();
    expect(await teams.leaveCommunityTeam(users[1], communityId, id)).toBe("left");
    expect(await db.factionWarDeparture.count()).toBe(0);
  });

  it("route : secret exigé, éteinte sans effet, ouverture puis rejeu", async () => {
    const call = (secret?: string) => route.GET(new Request("http://localhost/api/cron/faction-war", { headers: secret ? { authorization: `Bearer ${secret}` } : {} }));
    expect((await call()).status).toBe(401);
    expect((await call("faux")).status).toBe(401);
    expect(await db.factionWar.count()).toBe(0);
    expect(await (await call("secret-de-test")).json()).toMatchObject({ enabled: true, opened: 2, closed: 0, failed: 0 });
    expect(await (await call("secret-de-test")).json()).toMatchObject({ opened: 0 });
    vi.stubEnv("FACTION_WAR_ENABLED", "");
    expect(await (await call("secret-de-test")).json()).toEqual({ enabled: false });
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("secret-de-test")).status).toBe(503);
  });

  it("première guerre : rien d'antérieur à l'ouverture ; la suivante compte dès le 1er à minuit", async () => {
    const { users } = await family("Alpha", 1);
    await play(users[0], 1);
    const middle = new Date(war.startAt.getTime() + 10 * DAY);
    await run(middle);
    expect((await read(users[0], middle))?.me.points).toBe(0);
    await run();
    const next = await db.factionWar.findUniqueOrThrow({ where: { communityId_startAt: { communityId, startAt: war.endAt } } });
    expect(next.countsFrom).toEqual(war.endAt);
  });

  it("clôture simultanée puis rejouée : un seul classement, une seule distinction par membre, victoire au bon camp", async () => {
    await open();
    const small = await family("Trois", 3);
    const big = await family("Dix", 10);
    for (const userId of small.users) await play(userId, 5);
    for (const userId of big.users) await play(userId, 4);
    const reports = await Promise.all([run(), run(), run()]);
    expect(reports.reduce((sum, { closed }) => sum + closed, 0)).toBe(1);
    expect(reports.reduce((sum, { rewarded }) => sum + rewarded, 0)).toBe(13);
    expect(await run()).toMatchObject({ closed: 0, rewarded: 0 });
    const rewards = await db.factionWarReward.findMany();
    expect(rewards).toHaveLength(13);
    expect(rewards.filter(({ won }) => won).map(({ userId }) => userId).sort()).toEqual([...small.users].sort());
    expect(await db.xpEvent.count({ where: { reason: { not: "SESSION_VALIDATED_BONUS" } } })).toBe(0);

    const screen = await read(big.users[0], after);
    expect(screen?.last).toMatchObject({ reward: { points: 200, tier: 2, won: false }, standings: [{ name: "Trois", rank: 1, members: 3, points: 750 }, { name: "Dix", rank: 2 }] });
    expect(JSON.stringify((await db.factionWar.findFirstOrThrow({ where: { closedAt: { not: null } } })).standings)).not.toContain(small.users[1]);
  }, 30_000);

  it("la guerre n'est pas close avant sa fin, ni dans l'heure qui suit", async () => {
    await open();
    expect(await run(new Date(war.endAt.getTime() - 1))).toMatchObject({ closed: 0 });
    expect(await run(new Date(war.endAt.getTime() + 30 * 60_000))).toMatchObject({ closed: 0, opened: 2 });
    expect((await read(await member(), new Date(war.endAt.getTime() + 30 * 60_000)))?.closing).toBe(true);
  });

  it("vrai départ : les points restent à l'ancienne famille, la nouvelle repart de zéro, puis le passage est effacé", async () => {
    await open();
    const [alpha, beta] = [await family("Alpha", 3), await family("Beta", 2)];
    const mover = alpha.users[2];
    // Actions juste avant le départ réel : la guerre du mois en cours les contient (sauf dans la première seconde du mois).
    await db.xpEvent.createMany({ data: [1, 2].map((i) => ({ communityId, userId: mover, reason: "SESSION_VALIDATED_BONUS" as const, sourceId: `avant${i}`, amount: 60, createdAt: new Date(Math.max(war.startAt.getTime(), Date.now() - 1_000)) })) });
    expect(await teams.leaveCommunityTeam(mover, communityId, alpha.id)).toBe("left");
    expect(await db.factionWarDeparture.findMany()).toMatchObject([{ userId: mover, teamId: alpha.id }]);
    await db.communityTeamMember.create({ data: { communityId, teamId: beta.id, userId: mover } });
    const screen = await read(mover, new Date());
    expect(screen).toMatchObject({ family: { name: "Beta" }, me: { points: 50, campPoints: 0, rank: null } });
    expect(screen?.war?.standings.find(({ name }) => name === "Alpha")).toMatchObject({ points: 50, members: 1 });
    expect(screen?.war?.standings.find(({ name }) => name === "Beta")).toMatchObject({ points: 0, members: 0 });
    await run();
    expect(await db.factionWarDeparture.count()).toBe(0);
    expect(await db.factionWarReward.findMany()).toMatchObject([{ userId: mover, points: 50, tier: 1, won: false }]);
  });

  it("dissolution : tous les passages sont gardés, la famille vide n'est plus classée", async () => {
    await open();
    const [alpha, beta, gamma] = [await family("Alpha", 2), await family("Beta", 2), await family("Gamma", 2)];
    for (const { users } of [alpha, beta, gamma]) for (const userId of users) await play(userId, users === alpha.users ? 3 : 2);
    expect(await teams.dissolveCommunityTeam(alpha.users[0], communityId, alpha.id)).toBe("dissolved");
    expect(await db.factionWarDeparture.count()).toBe(2);
    await run();
    const screen = await read(alpha.users[0], after);
    expect(screen?.last?.standings.map(({ name, rank }) => [name, rank])).toEqual([["Beta", 1], ["Gamma", 1]]);
    expect(await db.factionWarReward.count({ where: { won: true } })).toBe(4);
    // Seules les journées déjà passées au moment du départ comptaient pour la famille dissoute : les membres gardent leur palier.
    expect(await db.factionWarReward.count({ where: { userId: { in: beta.users.concat(gamma.users) }, tier: 1 } })).toBe(4);
  });

  it("dissolution entre la fin du mois et la clôture : la famille garde sa victoire", async () => {
    await open();
    const [alpha, beta] = [await family("Alpha", 2), await family("Beta", 2)];
    for (const userId of alpha.users) await play(userId, 3);
    for (const userId of beta.users) await play(userId, 2);
    // Même écriture que `recordFactionDepartures`, datée de 30 minutes après la fin.
    const leftAt = new Date(war.endAt.getTime() + 30 * 60_000);
    await db.factionWarDeparture.createMany({ data: alpha.users.map((userId) => ({ communityId, teamId: alpha.id, userId, joinedAt: new Date(war.startAt.getTime() - 8 * DAY), leftAt })) });
    await db.communityTeamMember.deleteMany({ where: { teamId: alpha.id } });
    await run();
    expect((await read(alpha.users[0], after))?.last).toMatchObject({ standings: [{ name: "Alpha", rank: 1 }, { name: "Beta", rank: 2 }], reward: { won: true } });
  });

  const average = async (viewer: string, name = "Alpha", now = new Date()) => {
    const row = (await read(viewer, now))!.war!.standings.find((standing) => standing.name === name)!;
    return { points: row.points, members: row.members };
  };
  /** Une journée pleine (50 points) gagnée à l'instant : après l'arrivée dans la famille, avant le départ. */
  const playNow = (userId: string) => db.xpEvent.createMany({
    data: [1, 2].map(() => ({ communityId, userId, reason: "SESSION_VALIDATED_BONUS" as const, sourceId: `n${++serial}`, amount: 60 })),
  });
  /** Entrée dans la famille au début de la guerre : les actions « maintenant » sont forcément après. */
  const enter = (userId: string, teamId: string) => db.communityTeamMember.create({ data: { communityId, teamId, userId, joinedAt: war.startAt } });
  const noCooldown = () => db.membership.updateMany({ data: { lastTeamLeftAt: null } });

  it("nouveau membre : ses points comptent tout de suite, pas ceux gagnés avant d'entrer", async () => {
    await open();
    const { id } = await family("Alpha", 1);
    const rookie = await member();
    await play(rookie, 1);
    await db.communityTeamMember.create({ data: { communityId, teamId: id, userId: rookie, joinedAt: new Date(war.startAt.getTime() + DAY) } });
    await db.xpEvent.createMany({ data: [1, 2].map(() => ({ communityId, userId: rookie, reason: "SESSION_VALIDATED_BONUS" as const, sourceId: `j${++serial}`, amount: 60, createdAt: new Date(war.startAt.getTime() + DAY + 1_000) })) });
    expect(await read(rookie, new Date(war.startAt.getTime() + DAY + 2_000))).toMatchObject({ me: { points: 50, campPoints: 50 }, war: { standings: [{ members: 1, points: 50 }] } });
  });

  it("départ, retour, allers-retours : total et diviseur ne bougent pas, la personne n'est comptée qu'une fois", async () => {
    await open();
    const { id, users } = await family("Alpha", 2);
    for (const userId of users) await playNow(userId);
    const mover = await member();
    await enter(mover, id);
    await playNow(mover);
    const expected = { points: 150, members: 3 };
    expect(await average(users[0])).toEqual(expected);
    for (let turn = 0; turn < 3; turn++) {
      expect(await teams.leaveCommunityTeam(mover, communityId, id)).toBe("left");
      expect(await average(users[0])).toEqual(expected);
      expect(await teams.joinCommunityTeam(mover, communityId, id)).toBe("cooldown");
      await noCooldown();
      expect(await teams.joinCommunityTeam(mover, communityId, id)).toBe("joined");
      await playNow(mover); // plafond du jour déjà atteint : rien de plus.
      expect(await average(users[0])).toEqual(expected);
    }
  });

  it("parti puis exclu du serveur : sort du total ET du diviseur ; réadmis, revient dans les deux", async () => {
    await open();
    const { id, users } = await family("Alpha", 2);
    for (const userId of users) await playNow(userId);
    const mover = await member();
    await enter(mover, id);
    await playNow(mover);
    await teams.leaveCommunityTeam(mover, communityId, id);
    const status = (value: "ACTIVE" | "REMOVED") => db.membership.updateMany({ where: { userId: mover }, data: { status: value } });
    await status("REMOVED");
    expect(await average(users[0])).toEqual({ points: 100, members: 2 });
    await status("ACTIVE");
    expect(await average(users[0])).toEqual({ points: 150, members: 3 });
  });

  it("suppression de compte, encore membre ou déjà parti : sort du total ET du diviseur", async () => {
    await open();
    const { id, users } = await family("Alpha", 2);
    for (const userId of users) await playNow(userId);
    const [stays, left] = [await member(), await member()];
    for (const userId of [stays, left]) {
      await enter(userId, id);
      await playNow(userId);
    }
    await teams.leaveCommunityTeam(left, communityId, id);
    expect(await average(users[0])).toEqual({ points: 200, members: 4 });
    const none = async () => [];
    const blobOps = { listPublicUrls: none, listPrivatePaths: none, deletePublic: none, deletePrivate: none } as never;
    const { deleteAccount } = await import("@/lib/account-deletion");
    for (const userId of [stays, left]) expect((await deleteAccount(userId, { blobOps })).status).toBe("deleted");
    expect(await average(users[0])).toEqual({ points: 100, members: 2 });
    expect(await db.factionWarDeparture.count()).toBe(0);
  }, 30_000);

  // Conséquence assumée de la suppression du délai (docs/FACTIONS.md) : ces chiffres la figent.
  it("sans délai : une recrue à 50 points dilue aussitôt, et partir n'annule rien ; il faut 7 jours avant la famille suivante", async () => {
    await open();
    const [alpha, beta] = [await family("Alpha", 2), await family("Beta", 1)];
    for (const userId of alpha.users) await play(userId, 4);
    const spy = await member();
    await enter(spy, alpha.id);
    await playNow(spy);
    const now = new Date(war.endAt.getTime() - DAY);
    expect(await average(alpha.users[0], "Alpha", now)).toEqual({ points: 450, members: 3 });
    await teams.leaveCommunityTeam(spy, communityId, alpha.id);
    expect(await average(alpha.users[0], "Alpha", now)).toEqual({ points: 450, members: 3 });
    expect(await teams.joinCommunityTeam(spy, communityId, beta.id)).toBe("cooldown");
  });

  it("membre exclu du serveur : ne compte plus dans la moyenne ni dans le minimum de 2", async () => {
    await open();
    const { users } = await family("Alpha", 3);
    for (const userId of users) await play(userId, 2);
    await db.membership.updateMany({ where: { userId: users[2] }, data: { status: "REMOVED" } });
    expect((await read(users[0]))?.war?.standings[0]).toMatchObject({ members: 2, points: 200, rank: 1 });
    await db.membership.updateMany({ where: { userId: users[1] }, data: { status: "REMOVED" } });
    expect((await read(users[0]))?.war?.standings[0]).toMatchObject({ members: 1, rank: null });
  });

  it("sources : missions, étages seul et en famille, heure Steam ; le bonus de partie détectée ne compte pas", async () => {
    await open();
    const { id: teamId, users: [userId] } = await family("Alpha", 1);
    const day = (n: number) => new Date(war.startAt.getTime() + n * DAY + 3_600_000);
    await db.missionAssignment.createMany({ data: [
      { communityId, userId, scope: "DAILY", periodKey: "a", slot: 0, missionType: "T", target: 1, status: "COMPLETED", completedAt: day(0) },
      { communityId, userId, scope: "WEEKLY", periodKey: "b", slot: 0, missionType: "T", target: 1, status: "COMPLETED", completedAt: day(1) },
      { communityId, userId, scope: "DAILY", periodKey: "c", slot: 0, missionType: "T", target: 1, status: "ACTIVE" },
    ] });
    await db.xpEvent.createMany({ data: [
      { communityId, userId, reason: "STEAM_PLAY", sourceId: "2027-01-01:h1", amount: 20, createdAt: day(2) },
      { communityId, userId, reason: "STEAM_PLAY", sourceId: "party:x", amount: 20, createdAt: day(2) },
      { communityId, userId, reason: "CREATE_SESSION", sourceId: "x", amount: 30, createdAt: day(2) },
    ] });
    const definition = await db.towerChallengeDefinition.create({ data: { communityId, title: "D", instructions: "i", rewardFloors: 2 } });
    const attempt = (n: number, extra: object) => db.towerChallengeAttempt.create({ data: { communityId, userId, definitionId: definition.id, requestKey: `r${n}`, title: "D", instructions: "i", rewardFloors: 2, assignedAt: day(n), expiresAt: day(n + 2), status: "APPROVED", rewardedAt: day(n), ...extra } });
    await attempt(3, {});
    await attempt(4, { teamId, participants: { create: { userId, rewardedAt: day(4) } } });
    await attempt(5, { status: "REJECTED", rewardedAt: null });
    expect((await read(userId))?.me.points).toBe(10 + 20 + 5 + 20 + 20);
  });

  it("autre serveur : son activité, ses familles et ses membres restent chez lui", async () => {
    await open();
    await open(otherId);
    const [here, there] = [await family("Ici", 2), await family("Ailleurs", 2, otherId)];
    await db.membership.create({ data: { communityId: otherId, userId: here.users[0], status: "ACTIVE" } });
    await play(here.users[0], 3, otherId);
    await play(there.users[0], 3, otherId);
    const screen = await read(here.users[0]);
    expect(screen?.me.points).toBe(0);
    expect(screen?.war?.standings.map(({ name }) => name)).toEqual(["Ici"]);
    expect(await read(there.users[0])).toBeNull();
  });

  it("profil masqué : absent du camp pour les autres, sans place sautée, visible pour soi ; ses points comptent", async () => {
    await open();
    const { users: [hidden, viewer, third] } = await family("Alpha", 3);
    await play(hidden, 5);
    await play(viewer, 3);
    await play(third, 2);
    await db.userProfileVisibility.create({ data: { userId: hidden, visibility: "HIDDEN" } });
    const screen = await read(viewer);
    expect(screen?.camp.map(({ userId, rank }) => [userId, rank])).toEqual([[viewer, 1], [third, 2]]);
    expect(JSON.stringify(screen)).not.toContain(hidden);
    expect(screen?.war?.standings[0]).toMatchObject({ members: 3, points: 500 });
    expect((await read(hidden))?.me.rank).toBe(1);
  });

  it("#1079 : un pseudo injurieux est masqué dans « Mon camp »", async () => {
    const { users: [viewer, rude] } = await family("Alpha", 2);
    await db.user.update({ where: { id: rude }, data: { discordName: "connard69" } });
    await open();
    await play(viewer, 1);
    await play(rude, 2);
    expect((await read(viewer))?.camp.map(({ name }) => name)).toEqual(["Joueur masqué", expect.stringMatching(/^Joueur \d+$/)]);
  });

  it("membre parti du serveur : aucune distinction ; familles fermées sur le serveur : ni guerre ni lecture", async () => {
    await open();
    const { users } = await family("Alpha", 2);
    for (const userId of users) await play(userId, 2);
    await db.membership.updateMany({ where: { userId: users[1] }, data: { status: "REMOVED" } });
    await run();
    expect((await db.factionWarReward.findMany()).map(({ userId }) => userId)).toEqual([users[0]]);
    await db.community.updateMany({ data: { communityTeamsEnabled: false } });
    expect(await run()).toMatchObject({ communities: 0 });
    expect(await read(users[0])).toMatchObject({ teamsOpen: false, war: null, last: null });
  });
});
