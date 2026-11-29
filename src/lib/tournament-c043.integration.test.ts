import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";

/**
 * C043 (partie GameNight, amendement 3 de Maxime) — tournoi individuel de bout en bout, comptes séparés : création par
 * l'action réelle (`createTournamentAction`, annonce par le bot configurée), deux inscrits, lancement du tableau, déclaration
 * du résultat, champion et statut terminé ; XP du résultat selon la règle anti-abus de l'audit 1.11 (au moins 3 participants
 * établis : aucun XP à deux inscrits, XP versée à trois) ; la file contient l'annonce prévue (annonce + fil) et AUCUN appel
 * Discord n'est fait (`fetch` piégé, executor éteint). PostgreSQL local (`TEST_DATABASE_URL`, jamais Neon).
 */
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (!["postgres:", "postgresql:"].includes(target.protocol) || target.hostname !== "127.0.0.1" || target.searchParams.has("host")) {
    throw new Error("PostgreSQL loopback isolé requis");
  }
}
const mocks = vi.hoisted(() => ({ user: { id: "" } }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => mocks.user }));
vi.mock("next/navigation", () => ({ redirect: (location: string) => { throw new Error("REDIRECT:" + location); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), after: () => undefined }));
if (!url) console.warn("[tournament-c043.integration.test] TEST_DATABASE_URL absente : suite SKIPPÉE, C043 NON validé sur SQL réel.");

describe.skipIf(!url)("C043 — tournoi individuel de bout en bout (PostgreSQL, Discord jamais appelé)", () => {
  let db: import("@prisma/client").PrismaClient;
  const scope = "c043-" + randomUUID().slice(0, 8);
  const ids: Record<string, string> = {};
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
  });
  async function cleanup() {
    const tournaments = await db.tournament.findMany({ where: { name: { startsWith: scope } }, select: { id: true } });
    const sourceIds = tournaments.map(t => t.id);
    const events = await db.notificationEvent.findMany({ where: { sourceId: { in: sourceIds } }, select: { id: true } });
    await db.notificationDelivery.deleteMany({ where: { eventId: { in: events.map(e => e.id) } } });
    await db.notificationEvent.deleteMany({ where: { id: { in: events.map(e => e.id) } } });
    await db.xpEvent.deleteMany({ where: { userId: { in: Object.values(ids) } } });
    await db.tournament.deleteMany({ where: { id: { in: sourceIds } } });
    await db.game.deleteMany({ where: { name: { startsWith: scope } } });
    await db.user.deleteMany({ where: { discordId: { startsWith: scope } } });
  }
  afterAll(async () => {
    if (db) { await cleanup(); await db.$disconnect(); }
    fetchSpy?.mockRestore();
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    vi.stubEnv("DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED", "true");
    vi.stubEnv("DISCORD_BOT_GUILD_ID", "guild-c043");
    vi.stubEnv("DISCORD_BOT_TOURNAMENT_CHANNEL_ID", "chan-c043");
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "false");
    vi.stubEnv("COMMUNITY_CHANNELS_ENABLED", "false");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => { throw new Error("Aucun appel réseau attendu (Discord compris)"); });
    await cleanup();
    const { getDefaultCommunityId } = await import("./default-community");
    ids.community = await getDefaultCommunityId();
    for (const name of ["organizer", "rival", "third"]) {
      ids[name] = (await db.user.create({ data: { discordId: scope + "-" + name, discordName: scope + "-" + name } })).id;
      await db.membership.create({ data: { userId: ids[name], communityId: ids.community, status: "ACTIVE", joinedAt: new Date("2026-01-01") } });
    }
    ids.game = (await db.game.create({ data: { name: scope + " Rocket League", source: "MANUAL", addedById: ids.organizer } })).id;
  });

  async function createViaAction(name: string) {
    const { createTournamentAction } = await import("@/app/tournois/actions");
    mocks.user = { id: ids.organizer };
    const form = new FormData();
    form.set("creationKey", "c043-" + randomUUID());
    form.set("name", name);
    form.set("gameId", ids.game);
    form.set("maxPlayers", "4");
    form.set("format", "INDIVIDUAL");
    const redirect = await createTournamentAction(form).then(() => "", (error: Error) => error.message);
    const tournament = await db.tournament.findFirstOrThrow({ where: { name } });
    expect(redirect).toBe("REDIRECT:/tournois/" + tournament.id);
    return tournament;
  }

  /** Joue tous les matchs jouables jusqu'à la clôture ; `winner` l'emporte dès qu'il joue. */
  async function playOut(tournamentId: string, winner: string) {
    const { declareWinner } = await import("./tournaments");
    for (let guard = 0; guard < 6; guard++) {
      const match = await db.tournamentMatch.findFirst({ where: { tournamentId, player1Id: { not: null }, player2Id: { not: null }, winnerId: null }, orderBy: [{ round: "asc" }, { position: "asc" }] });
      if (!match) break;
      const result = await declareWinner(match.id, [match.player1Id, match.player2Id].includes(winner) ? winner : match.player1Id!, ids.organizer);
      expect(result.ok).toBe(true);
    }
  }

  it("trois inscrits établis : XP du résultat versée, la plus haute au champion", async () => {
    const { registerTournamentParticipant } = await import("./tournament-registration");
    const { generateBracket } = await import("./tournaments");
    const tournament = await createViaAction(scope + " Coupe à trois");
    for (const name of ["organizer", "rival", "third"]) expect(await registerTournamentParticipant(ids[name], tournament.id)).toBe("registered");
    await generateBracket(tournament.id);
    await playOut(tournament.id, ids.rival);
    expect(await db.tournament.findUniqueOrThrow({ where: { id: tournament.id } })).toMatchObject({ status: "DONE", championId: ids.rival });
    const xp = await db.xpEvent.findMany({ where: { reason: "TOURNAMENT_RESULT", userId: { in: [ids.organizer, ids.rival, ids.third] } }, select: { userId: true, amount: true } });
    const byUser = new Map(xp.map(e => [e.userId, e.amount]));
    expect(byUser.get(ids.rival)).toBeGreaterThan(0);
    for (const other of [ids.organizer, ids.third]) expect(byUser.get(ids.rival)!).toBeGreaterThan(byUser.get(other) ?? 0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("création → file d'annonce, deux inscrits, résultat déclaré, champion, statut terminé, sans XP (règle 1.11) ni appel Discord", async () => {
    const { registerTournamentParticipant } = await import("./tournament-registration");
    const { generateBracket, declareWinner } = await import("./tournaments");

    // 1. Création par l'action réelle (session simulée de l'organisateur).
    const tournament = await createViaAction(scope + " Coupe");
    const form = new FormData();
    form.set("name", scope + " Coupe");
    expect(form.get("name")).toBe(tournament.name);
    expect(tournament).toMatchObject({ status: "REGISTRATION", format: "INDIVIDUAL", announceViaBot: true, discordGuildId: "guild-c043", discordChannelId: "chan-c043" });

    // 2. La file contient l'annonce prévue : annonce + fil, en attente, rien n'est parti.
    const created = await db.notificationEvent.findMany({ where: { sourceId: tournament.id, eventType: "TOURNAMENT_CREATED" }, select: { id: true } });
    expect(created).toHaveLength(1);
    const deliveries = await db.notificationDelivery.findMany({ where: { eventId: created[0].id }, orderBy: { sequence: "asc" } });
    expect(deliveries.map(d => [d.targetSlot.split(":").pop(), d.channel, d.status])).toEqual([
      ["announce", "DISCORD_CHANNEL", "PENDING"], ["thread", "DISCORD_CHANNEL", "PENDING"],
    ]);

    // 3. Deux inscrits (organisateur et rival), lancement, déclaration du résultat par l'organisateur.
    expect(await registerTournamentParticipant(ids.organizer, tournament.id)).toBe("registered");
    expect(await registerTournamentParticipant(ids.rival, tournament.id)).toBe("registered");
    expect(await registerTournamentParticipant(ids.rival, tournament.id)).toBe("already");
    await generateBracket(tournament.id);
    expect((await db.tournament.findUniqueOrThrow({ where: { id: tournament.id } })).status).toBe("IN_PROGRESS");
    const playable = await db.tournamentMatch.findMany({ where: { tournamentId: tournament.id, player1Id: { not: null }, player2Id: { not: null }, winnerId: null } });
    expect(playable).toHaveLength(1);
    const result = await declareWinner(playable[0].id, ids.rival, ids.organizer);
    expect(result).toMatchObject({ ok: true, tournamentDone: true });

    // 4. Classement : le rival est champion ; statut terminé ; aucun XP à deux inscrits (règle anti-abus de l'audit 1.11).
    const done = await db.tournament.findUniqueOrThrow({ where: { id: tournament.id } });
    expect(done).toMatchObject({ status: "DONE", championId: ids.rival });
    expect(await db.xpEvent.count({ where: { reason: "TOURNAMENT_RESULT", userId: { in: [ids.organizer, ids.rival] } } })).toBe(0);

    // 5. Aucun appel Discord, et toujours une seule annonce de création en file.
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await db.notificationEvent.count({ where: { sourceId: tournament.id, eventType: "TOURNAMENT_CREATED" } })).toBe(1);
  });
});
