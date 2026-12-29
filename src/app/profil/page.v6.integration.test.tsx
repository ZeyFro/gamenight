import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** `/profil` V6 sur Postgres : données réelles, visibilité, cas vides. Nécessite `TEST_DATABASE_URL`, sinon SKIPPÉE. */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ user: vi.fn(), queries: [] as string[], profile: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/profil" }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/auth", () => ({ signOut: vi.fn() }));
vi.mock("@/components/v6/V6Profile", () => ({ V6Profile: (props: { overview: React.ReactNode; awards: React.ReactNode }) => { mocks.profile(props); return <main data-v6>{props.overview}{props.awards}</main>; } }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  const prisma = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL, log: [{ emit: "event", level: "query" }] });
  prisma.$on("query", ({ query }) => { if (/^(SELECT|INSERT|UPDATE|DELETE)/.test(query)) mocks.queries.push(query); });
  return { prisma };
});
if (!TEST_DATABASE_URL) console.warn("[profil/page.v6.integration.test] TEST_DATABASE_URL absente — suite SKIPPÉE.");

describe.skipIf(!TEST_DATABASE_URL)("/profil V6 (Postgres isolée)", () => {
  let db: import("@prisma/client").PrismaClient;
  let Page: typeof import("./page").default;
  let Layout: typeof import("./layout").default;
  let communityId: string;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    Page = (await import("./page")).default;
    Layout = (await import("./layout")).default;
  });
  afterAll(async () => { await db.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubEnv("NEW_DESIGN_ENABLED", "true");
    vi.stubEnv("V6_ENABLED", "true");
    await db.$executeRawUnsafe(`TRUNCATE "SessionInvite", "Vote", "Proposal", "Session", "SessionResult", "XpEvent", "Badge", "UserBadge", "CommunityMemberStats", "Game", "User" CASCADE`);
    communityId = await (await import("@/lib/default-community")).getDefaultCommunityId();
    await db.community.update({ where: { id: communityId }, data: { status: "ACTIVE" } });
  });

  async function member(discordId: string) {
    const user = await db.user.create({ data: { discordId, discordName: discordId } });
    await db.membership.create({ data: { userId: user.id, communityId, status: "ACTIVE" } });
    return { ...user, xpTotal: 0, xpLifetime: 7400, xpBalance: 10, streakCount: 0, bestStreakCount: 0, tournamentsParticipatedCount: 0 };
  }
  async function render(user: Awaited<ReturnType<typeof member>>) {
    mocks.user.mockResolvedValue(user);
    mocks.queries.length = 0;
    const html = renderToStaticMarkup(await Layout({ children: await Page({}) }));
    return { html, props: mocks.profile.mock.lastCall?.[0] as import("@/components/v6/V6Profile").V6ProfileProps };
  }
  const night = (createdById: string, gameId: string, date: string, status: "DONE" | "CANCELLED" = "DONE") => db.session.create({ data: { createdById, communityId, decidedGameId: gameId, status, date: new Date(date) } });
  const xp = (userId: string, reason: "PARTICIPATE" | "SESSION_RESULT" | "SUPERLATIVE_AWARD", sourceId: string, amount: number) => db.xpEvent.create({ data: { userId, communityId, reason, sourceId, amount } });

  it("profil neuf : rien d'inventé, vitrine et Tour absentes quand leurs interrupteurs sont éteints", async () => {
    const { html, props } = await render(await member("neuf"));
    expect(html).toContain("data-v6");
    expect(props).toMatchObject({ xpLifetime: 7400, showcase: null, topGames: [], rewards: [], history: [], stats: [{ label: "Participations", value: "0" }, { label: "Victoires", value: "0" }] });
    for (const text of ["Aucune soirée prévue", "Aucune activité", "Copier le lien", "Message Discord", "Modifier mon profil", "Ma config PC", "Se déconnecter", "Rang global"]) expect(html).toContain(text);
    expect(html).toContain('href="/profil/jeux#pc-config"');
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
    expect(html).not.toContain("/profil/personnalisation");
    const { PROFIL_ONGLETS } = await import("@/lib/profil-onglets");
    for (const page of PROFIL_ONGLETS.flatMap(({ sousPages }) => sousPages).filter(({ href, flag }) => !flag && href !== "/profil")) expect(html).toContain(`href="${page.href}"`);
  });

  it("V05 : seuil réel de niveau 5 dans le profil V6 et source dédiée à la réduction des animations", async () => {
    vi.stubEnv("BANNER_ANIMATION_LEVEL_ENABLED", "true");
    vi.stubEnv("AUTH_SECRET", "x".repeat(32));
    const { xpForLevel } = await import("@/lib/xp");
    const { V6Profile } = await vi.importActual<typeof import("@/components/v6/V6Profile")>("@/components/v6/V6Profile");
    const gif = "https://static.klipy.com/recette-v05-fictive.gif";
    const me = await member("banniere-v05");
    await db.user.update({ where: { id: me.id }, data: { bannerUrl: gif } });

    // Page et lectures réelles ; getCurrentUser est la session simulée de cette suite.
    // Le premier rendu capture les props serveur. Le second rend le vrai V6Profile/IdentityBanner,
    // sans demander l'image à un CDN : l'intégration de l'API teste séparément les octets fixes.
    const profileAt = async (xpLifetime: number) => {
      const { props } = await render({ ...me, bannerUrl: gif, xpLifetime });
      return { identity: props.identity, html: renderToStaticMarkup(<V6Profile {...props} />) };
    };

    const below = await profileAt(xpForLevel(5) - 1);
    expect(below.identity.level).toBe(4);
    const fixed = below.identity.bannerUrl;
    expect(fixed).toMatch(new RegExp(`^/api/profile-banner/${me.id}\\?v=[A-Za-z0-9_-]+import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** `/profil` V6 sur Postgres : données réelles, visibilité, cas vides. Nécessite `TEST_DATABASE_URL`, sinon SKIPPÉE. */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ user: vi.fn(), queries: [] as string[], profile: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/profil" }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/auth", () => ({ signOut: vi.fn() }));
vi.mock("@/components/v6/V6Profile", () => ({ V6Profile: (props: { overview: React.ReactNode; awards: React.ReactNode }) => { mocks.profile(props); return <main data-v6>{props.overview}{props.awards}</main>; } }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  const prisma = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL, log: [{ emit: "event", level: "query" }] });
  prisma.$on("query", ({ query }) => { if (/^(SELECT|INSERT|UPDATE|DELETE)/.test(query)) mocks.queries.push(query); });
  return { prisma };
});
if (!TEST_DATABASE_URL) console.warn("[profil/page.v6.integration.test] TEST_DATABASE_URL absente — suite SKIPPÉE.");

describe.skipIf(!TEST_DATABASE_URL)("/profil V6 (Postgres isolée)", () => {
  let db: import("@prisma/client").PrismaClient;
  let Page: typeof import("./page").default;
  let Layout: typeof import("./layout").default;
  let communityId: string;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    Page = (await import("./page")).default;
    Layout = (await import("./layout")).default;
  });
  afterAll(async () => { await db.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubEnv("NEW_DESIGN_ENABLED", "true");
    vi.stubEnv("V6_ENABLED", "true");
    await db.$executeRawUnsafe(`TRUNCATE "SessionInvite", "Vote", "Proposal", "Session", "SessionResult", "XpEvent", "Badge", "UserBadge", "CommunityMemberStats", "Game", "User" CASCADE`);
    communityId = await (await import("@/lib/default-community")).getDefaultCommunityId();
    await db.community.update({ where: { id: communityId }, data: { status: "ACTIVE" } });
  });

  async function member(discordId: string) {
    const user = await db.user.create({ data: { discordId, discordName: discordId } });
    await db.membership.create({ data: { userId: user.id, communityId, status: "ACTIVE" } });
    return { ...user, xpTotal: 0, xpLifetime: 7400, xpBalance: 10, streakCount: 0, bestStreakCount: 0, tournamentsParticipatedCount: 0 };
  }
  async function render(user: Awaited<ReturnType<typeof member>>) {
    mocks.user.mockResolvedValue(user);
    mocks.queries.length = 0;
    const html = renderToStaticMarkup(await Layout({ children: await Page({}) }));
    return { html, props: mocks.profile.mock.lastCall?.[0] as import("@/components/v6/V6Profile").V6ProfileProps };
  }
  const night = (createdById: string, gameId: string, date: string, status: "DONE" | "CANCELLED" = "DONE") => db.session.create({ data: { createdById, communityId, decidedGameId: gameId, status, date: new Date(date) } });
  const xp = (userId: string, reason: "PARTICIPATE" | "SESSION_RESULT" | "SUPERLATIVE_AWARD", sourceId: string, amount: number) => db.xpEvent.create({ data: { userId, communityId, reason, sourceId, amount } });

  it("profil neuf : rien d'inventé, vitrine et Tour absentes quand leurs interrupteurs sont éteints", async () => {
    const { html, props } = await render(await member("neuf"));
    expect(html).toContain("data-v6");
    expect(props).toMatchObject({ xpLifetime: 7400, showcase: null, topGames: [], rewards: [], history: [], stats: [{ label: "Participations", value: "0" }, { label: "Victoires", value: "0" }] });
    for (const text of ["Aucune soirée prévue", "Aucune activité", "Copier le lien", "Message Discord", "Modifier mon profil", "Ma config PC", "Se déconnecter", "Rang global"]) expect(html).toContain(text);
    expect(html).toContain('href="/profil/jeux#pc-config"');
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
    expect(html).not.toContain("/profil/personnalisation");
    const { PROFIL_ONGLETS } = await import("@/lib/profil-onglets");
    for (const page of PROFIL_ONGLETS.flatMap(({ sousPages }) => sousPages).filter(({ href, flag }) => !flag && href !== "/profil")) expect(html).toContain(`href="${page.href}"`);
  });

));
    expect(below.identity.stillBannerUrl).toBe(fixed);
    expect(JSON.stringify(below.identity)).not.toContain(gif);
    expect(below.html).toContain(`src="${fixed}"`);
    expect(below.html).toContain(`srcSet="${fixed}"`);
    expect(below.html).toContain('media="(prefers-reduced-motion: reduce)"');
    expect(below.html).not.toContain(gif);

    const unlocked = await profileAt(xpForLevel(5));
    expect(unlocked.identity.level).toBe(5);
    expect(unlocked.identity.bannerUrl).toBe(gif);
    expect(unlocked.identity.stillBannerUrl).toBe(fixed);
    expect(unlocked.html).toContain(`src="${gif}"`);
    expect(unlocked.html).toContain(`srcSet="${fixed}"`);
    expect(unlocked.html).toContain('media="(prefers-reduced-motion: reduce)"');

    // Le passage du seuil ne remplace jamais le GIF conservé.
    expect((await db.user.findUniqueOrThrow({ where: { id: me.id }, select: { bannerUrl: true } })).bannerUrl).toBe(gif);
  });

  it("le chiffre du registre s'appelle « Participations » : soirée annulée après le vote et « Jouer maintenant » comprises", async () => {
    const me = await member("registre");
    const game = await db.game.create({ data: { name: "Portal", source: "MANUAL", addedById: me.id } });
    const [done, cancelled] = [await night(me.id, game.id, "2026-12-12T20:00:00Z"), await night(me.id, game.id, "2026-12-13T20:00:00Z", "CANCELLED")];
    for (const id of [done.id, cancelled.id, "jouer-maintenant"]) await xp(me.id, "PARTICIPATE", id, 20);
    const { html, props } = await render(me);
    expect(props.stats[0]).toEqual({ label: "Participations", value: "3" });
    expect(props.history).toHaveLength(1);
    expect(html).not.toContain("Soirées jouées");
  });

  it("historique : XP et joueurs du registre, soirée retirée ou annulée absente, soirée purgée résumée", async () => {
    const [me, other] = [await member("moi"), await member("autre")];
    const game = await db.game.create({ data: { name: "Minecraft", source: "MANUAL", addedById: me.id } });
    const mine = await night(me.id, game.id, "2026-12-12T20:00:00Z");
    const revoked = await night(other.id, game.id, "2026-12-13T20:00:00Z");
    const cancelled = await night(me.id, game.id, "2026-12-14T20:00:00Z", "CANCELLED");
    for (const { id } of [mine, revoked, cancelled]) await xp(me.id, "PARTICIPATE", id, 50);
    await xp(other.id, "PARTICIPATE", mine.id, 50);
    await xp(me.id, "SESSION_RESULT", mine.id, 30);
    await xp(me.id, "SUPERLATIVE_AWARD", `${mine.id}:mvp`, 20);
    await db.sessionResult.createMany({ data: [
      { communityId, userId: me.id, sessionId: mine.id, placement: 1, gameId: game.id, gameName: "Minecraft", sessionDate: mine.date },
      { communityId, userId: me.id, sessionId: null, placement: 2, gameId: game.id, gameName: "Minecraft", sessionDate: new Date("2025-12-12T20:00:00Z") },
    ] });
    const { props } = await render(me);
    expect(props.history).toEqual([
      { id: mine.id, game: "Minecraft", cover: null, when: "Samedi 12 décembre", players: 2, xp: 100, href: `/sessions/${mine.id}` },
      expect.objectContaining({ game: "Minecraft", players: null, xp: null, href: null }),
    ]);
    expect(props.topGames).toEqual([{ id: game.id, name: "Minecraft", nights: 2, cover: null }]);
    expect(props.stats[1]).toEqual({ label: "Victoires", value: "1" });
  });

  it("récompenses : progression du serveur affiché, obtention lue en base", async () => {
    const me = await member("badges");
    const badge = (name: string, count: number) => db.badge.create({ data: { name, icon: "🏅", description: "", category: "PARTICIPATION", rarity: "COMMON", criteria: { type: "SESSIONS_PARTICIPATED", count }, modifiedById: me.id } });
    const [first, second] = [await badge("un", 1), await badge("trois", 3)];
    await db.userBadge.create({ data: { communityId, userId: me.id, badgeId: first.id } });
    await xp(me.id, "PARTICIPATE", "purgée", 50);
    const { props } = await render(me);
    expect(props.rewards.map(({ id, unlocked, progress }) => ({ id, unlocked, progress }))).toEqual([
      { id: first.id, unlocked: true, progress: { done: 1, total: 1 } },
      { id: second.id, unlocked: false, progress: { done: 1, total: 3 } },
    ]);
  });

  it("éteint : écran actuel, sans aucune lecture propre à la V6", async () => {
    const me = await member("éteint");
    vi.stubEnv("V6_ENABLED", "false");
    mocks.profile.mockClear();
    const off = await render(me);
    expect(mocks.profile).not.toHaveBeenCalled();
    expect(off.html).toContain("📊 Statistiques");
    expect(off.html).not.toContain("v6-");
    expect(mocks.queries.some((query) => query.includes('"public"."Badge"'))).toBe(false);
  });
});
