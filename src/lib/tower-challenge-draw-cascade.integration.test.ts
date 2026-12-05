// Bug Melah/CS2 (05/12/2026) : un joueur qui possède CS2 recevait "aucun défi disponible" (`/tower défi`)
// car les catalogues #845 (jeu précis) et #846 (genre) n'étaient importés nulle part dans
// `TowerChallengeDefinition`. Reproduit le bug puis vérifie la cascade de repli (niveaux 1 à 4) et
// l'absence de tout jeu payant non possédé parmi les défis attribués.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TOWER_POPULAR_GAMES_CHALLENGES, TOWER_POPULAR_GAMES_LIST } from "@/lib/tower-challenge-popular-games-catalogue";
import { TOWER_FREE_TO_PLAY_POPULAR_GAMES } from "@/lib/tower-free-to-play-games";

const url = process.env.TEST_DATABASE_URL;
const clock = vi.hoisted(() => ({ now: new Date("2026-12-05T12:00:00Z") }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
if (!url) console.warn("[tower-challenge-draw-cascade] Postgres absent : intégrations ignorées.");

describe.skipIf(!url)("cascade de repli du tirage Tower solo (bug Melah/CS2)", () => {
  let db: import("@prisma/client").PrismaClient;
  let api: typeof import("./tower-challenges");
  const communityId = "tower-cascade";
  const melah = "tower-cascade-melah";
  const empty = "tower-cascade-sansjeu";

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    api = await import("./tower-challenges");
    vi.spyOn(Date, "now").mockImplementation(() => clock.now.getTime());
  });
  afterAll(async () => {
    if (db) {
      // Nettoyage final (pas de beforeEach suivant) : jamais de ligne résiduelle pour un autre test/fichier
      // qui compterait `TowerChallengeAttempt`/`TowerChallengeDefinition` sans filtre de communauté.
      await db.towerChallengeAttempt.deleteMany({ where: { communityId } });
      await db.towerChallengeDefinition.deleteMany({ where: { communityId } });
      await db.towerChallengeProgress.deleteMany({ where: { communityId } });
      await db.userGame.deleteMany({ where: { userId: { in: [melah, empty] } } });
      await db.membership.deleteMany({ where: { communityId } });
      await db.community.deleteMany({ where: { id: communityId } });
      await db.game.deleteMany({ where: { id: "tower-cascade-cs2" } });
      await db.user.deleteMany({ where: { id: { in: [melah, empty] } } });
    }
    await db?.$disconnect();
    vi.restoreAllMocks();
  });
  afterEach(() => { clock.now = new Date("2026-12-05T12:00:00Z"); });

  beforeEach(async () => {
    clock.now = new Date("2026-12-05T12:00:00Z");
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("GAME_PLATFORMS_ENABLED", "false");
    await db.towerChallengeAttempt.deleteMany({ where: { communityId } });
    await db.towerChallengeDefinition.deleteMany({ where: { communityId } });
    await db.towerChallengeProgress.deleteMany({ where: { communityId } });
    await db.userGame.deleteMany({ where: { userId: { in: [melah, empty] } } });
    await db.membership.deleteMany({ where: { communityId } });
    await db.community.deleteMany({ where: { id: communityId } });
    await db.game.deleteMany({ where: { id: "tower-cascade-cs2" } });
    await db.user.deleteMany({ where: { id: { in: [melah, empty] } } });
    await db.community.create({ data: { id: communityId, slug: communityId, name: communityId, status: "ACTIVE", towerChallengesEnabled: true } });
    await db.user.createMany({ data: [melah, empty].map(id => ({ id, discordId: id, discordName: id })) });
    await db.membership.createMany({ data: [melah, empty].map(userId => ({ communityId, userId, status: "ACTIVE", joinedAt: new Date("2020-01-01T00:00:00Z") })) });
    // Melah possède CS2, avec le NOM réel de la table `Game` ("Counter-Strike 2"), différent du
    // libellé court "CS2" du catalogue #845 — c'est exactement la situation du bug signalé.
    await db.game.create({ data: { id: "tower-cascade-cs2", name: "Counter-Strike 2", steamAppId: 730, source: "STEAM", addedById: melah } });
    await db.userGame.create({ data: { userId: melah, gameId: "tower-cascade-cs2", owned: true, source: "PERSONAL" } });
  });
  afterEach(async () => { vi.unstubAllEnvs(); });

  async function claim(userId: string, requestKey: string) {
    return api.claimSoloTowerChallenge({ communityId, userId, requestKey });
  }

  it("Melah (CS2 possédé) reçoit un défi CS2 du catalogue #845, jamais « aucun défi disponible »", async () => {
    const result = await claim(melah, "cascade-cs2-0000001");
    expect(result.status).toBe("CLAIMED");
    if (result.status !== "CLAIMED") return;
    const attempt = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: result.attemptId }, select: { title: true, instructions: true } });
    expect(attempt.title).toContain("Counter-Strike 2");
    const cs2Titles = new Set(TOWER_POPULAR_GAMES_CHALLENGES.filter(challenge => challenge.game === "CS2").map(challenge => challenge.title));
    const matchesCs2Catalogue = [...cs2Titles].some(title => attempt.title.includes(title) || attempt.instructions.includes(title));
    expect(matchesCs2Catalogue).toBe(true);
  });

  it("un joueur sans aucun jeu reçoit un défi (genre ou jeu gratuit), jamais zéro défi et jamais un jeu payant non possédé", async () => {
    const result = await claim(empty, "cascade-vide-0000001");
    expect(result.status).toBe("CLAIMED");
    if (result.status !== "CLAIMED") return;
    const attempt = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: result.attemptId }, select: { title: true } });
    // CS2 étant le seul jeu de la table `Game` dans ce test ET un jeu gratuit (niveau 2), c'est un résultat
    // valide même pour un joueur qui ne le possède pas ; sinon c'est un défi de genre (niveaux 3/4).
    const isFreeCs2OrGenre = attempt.title.startsWith("🎲 Genre : ") || attempt.title.includes("Counter-Strike 2");
    expect(isFreeCs2OrGenre).toBe(true);
  });

  it("niveau 4 pur : sans aucun jeu en base (même pas CS2), reçoit un défi de genre, jamais zéro défi", async () => {
    await db.userGame.deleteMany({ where: { userId: melah } });
    await db.game.deleteMany({ where: { id: "tower-cascade-cs2" } });
    const result = await claim(empty, "cascade-vide-niveau4-001");
    expect(result.status).toBe("CLAIMED");
    if (result.status !== "CLAIMED") return;
    const attempt = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: result.attemptId }, select: { title: true } });
    expect(attempt.title).toMatch(/^🎲 Genre : /);
  });

  it("jamais un jeu non possédé et payant parmi les défis importés/attribués par la cascade (ensemble complet)", async () => {
    await claim(melah, "cascade-cs2-0000002");
    await claim(empty, "cascade-vide-0000002");
    const definitions = await db.towerChallengeDefinition.findMany({ where: { communityId }, select: { gameId: true, category: true } });
    expect(definitions.length).toBeGreaterThan(0);
    const games = await db.game.findMany({ where: { id: { in: definitions.flatMap(def => def.gameId ? [def.gameId] : []) } }, select: { id: true, name: true, steamAppId: true } });
    const paidNonOwnedLabels = new Set(TOWER_POPULAR_GAMES_LIST.filter(label => !TOWER_FREE_TO_PLAY_POPULAR_GAMES.includes(label) && label !== "CS2"));
    for (const definition of definitions) {
      if (!definition.gameId) {
        // Niveau 3/4 (genre) : jamais de jeu précis, toujours marqué comme tel.
        expect(definition.category?.startsWith("GENRE:")).toBe(true);
        continue;
      }
      const game = games.find(g => g.id === definition.gameId);
      // Seul CS2 (possédé par Melah) ou un jeu gratuit peuvent avoir un `gameId` ici ; aucun jeu payant
      // non possédé (ex. Elden Ring, GTA V) n'a jamais été importé puisque personne ne le possède.
      expect(game?.name).toBe("Counter-Strike 2");
      expect(paidNonOwnedLabels.has("CS2")).toBe(false);
    }
  });
});
