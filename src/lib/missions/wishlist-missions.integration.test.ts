import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ user: vi.fn(), broken: false, logged: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.user }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: () => true, RATE_LIMIT_ERROR_KEY: "rate_limited" }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); } }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/logger", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/logger")>();
  return { ...real, logger: { ...real.logger, error: mocks.logged } };
});
// Vrai service, sauf quand un test simule sa panne (tirage avant le vote ET tirage de la progression).
vi.mock("@/lib/missions/mission-service", async (importOriginal) => {
  const real = await importOriginal<typeof import("./mission-service")>();
  return {
    ...real,
    ensureMissionsForUser: async (...args: Parameters<typeof real.ensureMissionsForUser>) => {
      if (mocks.broken) throw new Error("panne missions simulée");
      return real.ensureMissionsForUser(...args);
    },
  };
});
if (!TEST_DATABASE_URL) console.warn("[missions-wishlist] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("missions wishlist : vraies actions (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let actions: typeof import("@/app/wishlist/actions");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  let ownerId: string;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    actions = await import("@/app/wishlist/actions");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  // Ni Steam ni TCG : « voter pour la wishlist » est le seul type du jour hors réserve, il est donc toujours tiré.
  beforeEach(async () => {
    vi.stubEnv("MISSIONS_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    mocks.broken = false;
    mocks.logged.mockClear();
    await db.$executeRawUnsafe('TRUNCATE "Card", "MissionAssignment", "GameWishlistVote", "GameWishlist", "Game", "Membership", "Community", "User" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    userId = (await db.user.create({ data: { discordId: "wl-joueur", discordName: "Joueur" } })).id;
    ownerId = (await db.user.create({ data: { discordId: "wl-autre", discordName: "Autre" } })).id;
    for (const id of [userId, ownerId]) await db.membership.create({ data: { communityId, userId: id, status: "ACTIVE" } });
    mocks.user.mockResolvedValue({ id: userId });
  }, 30_000);

  const addGame = async (opts: { cid?: string; purchased?: boolean } = {}) => {
    const n = ++serial;
    const game = await db.game.create({ data: { name: `Jeu ${n}`, source: "IGDB", igdbId: 1000 + n, minPlayers: 2, addedById: ownerId } });
    return db.gameWishlist.create({
      data: { communityId: opts.cid ?? communityId, gameId: game.id, proposedById: ownerId, purchasedById: opts.purchased ? ownerId : null },
    });
  };
  const vote = (wishlistId: string, interested = true) => {
    const form = new FormData();
    form.set("wishlistId", wishlistId);
    form.set("interested", String(interested));
    return actions.voteWishlistAction(form);
  };
  const propose = (igdbId: number, reason = "") => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ igdbId: String(igdbId), name: `Jeu ${igdbId}`, coverUrl: "", reason })) form.set(key, value);
    return actions.proposeWishlistGameAction(form);
  };
  // « Proposer un jeu » existe aussi au jour, en réserve : la mission suivie ici est alors celle de la semaine.
  const mission = (missionType: string) => db.missionAssignment.findFirst({
    where: { userId, missionType, ...(missionType === "WISHLIST_PROPOSED" ? { scope: "WEEKLY" as const } : {}) },
  });

  it("vote créé = +1 ; 👎 compte aussi ; changer d'avis = 0", async () => {
    const [a, b] = [await addGame(), await addGame()];
    await addGame();
    expect(await vote(a.id, true)).toEqual({ ok: true });
    expect(await mission("WISHLIST_VOTED")).toMatchObject({ communityId, scope: "DAILY", target: 2, progress: 1, status: "ACTIVE" });
    await vote(a.id, false);
    await vote(a.id, true);
    await vote(a.id, false);
    expect(await mission("WISHLIST_VOTED")).toMatchObject({ progress: 1, status: "ACTIVE" });
    expect(await db.gameWishlistVote.findMany({ select: { wishlistId: true, interested: true } })).toEqual([{ wishlistId: a.id, interested: false }]);
    await vote(b.id, false);
    expect(await mission("WISHLIST_VOTED")).toMatchObject({ progress: 2, status: "COMPLETED" });
  });

  it("votes concurrents sur le même jeu (multi-clic) : une ligne, +1", async () => {
    const a = await addGame();
    await addGame();
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => vote(a.id, i % 2 === 0)));
    expect(results).toEqual(Array.from({ length: 6 }, () => ({ ok: true })));
    expect(await db.gameWishlistVote.count()).toBe(1);
    expect(await mission("WISHLIST_VOTED")).toMatchObject({ progress: 1, status: "ACTIVE" });
  });

  it("exactement 2 jeux restants : le premier vote du jour déclenche le tirage, compte, et la mission est terminable", async () => {
    const [a, b] = [await addGame(), await addGame()];
    expect(await db.missionAssignment.count()).toBe(0);
    await vote(a.id);
    expect(await mission("WISHLIST_VOTED")).toMatchObject({ progress: 1 });
    await vote(b.id);
    expect(await mission("WISHLIST_VOTED")).toMatchObject({ progress: 2, status: "COMPLETED" });
  });

  it("les 2 derniers jeux votés en même temps, sans tirage préalable : mission terminée", async () => {
    const [a, b] = [await addGame(), await addGame()];
    await Promise.all([vote(a.id), vote(b.id)]);
    expect(await mission("WISHLIST_VOTED")).toMatchObject({ progress: 2, status: "COMPLETED" });
    expect(await db.missionAssignment.count({ where: { scope: "DAILY" } })).toBe(3);
  });

  it("un seul jeu restant : mission non proposée (jeux achetés, déjà votés ou d'une autre communauté exclus), le vote passe", async () => {
    const last = await addGame();
    const voted = await addGame();
    await db.gameWishlistVote.create({ data: { wishlistId: voted.id, userId, interested: true } });
    await addGame({ purchased: true });
    await db.membership.create({ data: { communityId: otherCommunityId, userId, status: "ACTIVE" } });
    await addGame({ cid: otherCommunityId });
    await addGame({ cid: otherCommunityId });
    expect(await vote(last.id)).toEqual({ ok: true });
    expect(await mission("WISHLIST_VOTED")).toBeNull();
    expect(await db.gameWishlistVote.count({ where: { wishlistId: last.id } })).toBe(1);
  });

  it("le vote des AUTRES membres ne retire pas un jeu au joueur", async () => {
    const [a, b] = [await addGame(), await addGame()];
    for (const entry of [a, b]) await db.gameWishlistVote.create({ data: { wishlistId: entry.id, userId: ownerId, interested: true } });
    await vote(a.id);
    expect(await mission("WISHLIST_VOTED")).toMatchObject({ progress: 1 });
  });

  it("le nombre de jeux à voter compte aussi quand le TCG est utilisable", async () => {
    vi.stubEnv("TCG_ENABLED", "true");
    await db.card.create({ data: { code: "wishlist-carte", name: "Carte", rarity: "COMMON" } });
    const a = await addGame();
    await addGame();
    await vote(a.id);
    const daily = await db.missionAssignment.findMany({ where: { scope: "DAILY" } });
    expect(daily).toHaveLength(3);
    expect(daily.map(d => d.missionType)).toEqual(expect.arrayContaining(["BOOSTER_OPENED", "WISHLIST_VOTED"]));
    expect(await mission("WISHLIST_VOTED")).toMatchObject({ progress: 1 });
  });

  it("proposition nouvelle = +1 en semaine ; jeu déjà présent = 0, même pour un autre membre", async () => {
    await expect(propose(501)).rejects.toThrow(/REDIRECT:\/wishlist$/);
    expect(await mission("WISHLIST_PROPOSED")).toMatchObject({ communityId, scope: "WEEKLY", target: 1, progress: 1, status: "COMPLETED" });
    mocks.user.mockResolvedValue({ id: ownerId });
    await expect(propose(501)).rejects.toThrow(/REDIRECT:\/wishlist$/);
    expect(await db.gameWishlist.count()).toBe(1);
    expect(await db.missionAssignment.count({ where: { userId: ownerId } })).toBe(0);
  });

  it("propositions concurrentes du même jeu par deux membres : une entrée, un seul compté", async () => {
    await db.game.create({ data: { name: "Jeu 502", source: "IGDB", igdbId: 502, minPlayers: 2, addedById: ownerId } });
    // `getCurrentUser` est la première lecture de l'action : chaque appel reçoit son membre.
    mocks.user.mockResolvedValueOnce({ id: userId }).mockResolvedValueOnce({ id: ownerId });
    const results = await Promise.allSettled([propose(502), propose(502)]);
    for (const r of results) expect(r.status === "rejected" && String(r.reason)).toMatch(/REDIRECT:\/wishlist$/);
    expect(await db.gameWishlist.count()).toBe(1);
    expect(await db.missionAssignment.count({ where: { missionType: "WISHLIST_PROPOSED", scope: "WEEKLY", progress: 1 } })).toBe(1);
  });

  it("proposition refusée par la base (autre que doublon) : l'erreur remonte, rien n'est compté", async () => {
    const error = await propose(503, "raison\u0000invalide").catch((e: unknown) => e); // octet nul refusé par Postgres
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).not.toContain("REDIRECT");
    expect(await db.gameWishlist.count()).toBe(0);
    expect(await db.missionAssignment.count()).toBe(0);
  });

  it("réserves du jour : une disponibilité enregistrée et deux classements font avancer les missions", async () => {
    const dispo = await import("@/app/disponibilites/actions");
    const tierlist = await import("@/app/tierlist/actions");
    const form = (values: Record<string, string>) => {
      const data = new FormData();
      for (const [key, value] of Object.entries(values)) data.set(key, value);
      return data;
    };
    const games: string[] = [];
    for (const n of [1, 2]) {
      const game = await db.game.create({ data: { name: `Classable ${n}`, source: "IGDB", igdbId: 2000 + n, minPlayers: 2, addedById: ownerId } });
      await db.userGame.create({ data: { userId: ownerId, gameId: game.id, owned: true } });
      games.push(game.id);
    }
    expect(await dispo.addWeeklySlot(form({ dayOfWeek: "1", startTime: "20:00", endTime: "22:00" }))).toEqual({ ok: true });
    expect(await mission("AVAILABILITY_SET")).toMatchObject({ progress: 1, status: "COMPLETED" });
    await tierlist.setGameTierAction(form({ gameId: games[0], tier: "A" }));
    await tierlist.setGameTierAction(form({ gameId: games[0], tier: "A" })); // même rang : ne compte pas
    expect(await mission("TIERLIST_RANKED")).toMatchObject({ progress: 1 });
    await tierlist.setGameTierAction(form({ gameId: games[0], tier: "B" }));
    expect(await mission("TIERLIST_RANKED")).toMatchObject({ progress: 2, status: "COMPLETED" });
    expect(await db.tierlistEntry.findMany({ select: { tier: true } })).toEqual([{ tier: "B" }]);
  });

  it("interrupteur éteint : votes et propositions enregistrés, aucune écriture de mission", async () => {
    vi.stubEnv("MISSIONS_ENABLED", "");
    const a = await addGame();
    await addGame();
    await vote(a.id, true);
    await vote(a.id, false);
    await expect(propose(504)).rejects.toThrow(/REDIRECT:\/wishlist$/);
    expect(await db.gameWishlistVote.findMany({ select: { interested: true } })).toEqual([{ interested: false }]);
    expect(await db.gameWishlist.count()).toBe(3);
    expect(await db.missionAssignment.count()).toBe(0);
  });

  it("missions en panne : vote et proposition conservés, panne journalisée", async () => {
    mocks.broken = true;
    const a = await addGame();
    await addGame();
    expect(await vote(a.id)).toEqual({ ok: true });
    await expect(propose(505)).rejects.toThrow(/REDIRECT:\/wishlist$/);
    expect(await db.gameWishlistVote.count({ where: { wishlistId: a.id, userId } })).toBe(1);
    expect(await db.gameWishlist.count()).toBe(3);
    expect(await db.missionAssignment.count()).toBe(0);
    for (const hook of ["wishlist-vote-draw", "wishlist-voted", "wishlist-proposed"]) {
      expect(mocks.logged).toHaveBeenCalledWith("missions-progress", expect.any(Error), { hook });
    }
  });
});
