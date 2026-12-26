import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Assistant : parcours réel sur Postgres local, aucun réseau.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const { currentUser, activeCommunity } = vi.hoisted(() => ({ currentUser: vi.fn(), activeCommunity: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: currentUser }));
vi.mock("@/lib/community-isolation", async (original) => ({ ...(await original<typeof import("@/lib/community-isolation")>()), resolveActiveCommunityId: activeCommunity }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: (fn: unknown) => fn, revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[assistant] TEST_DATABASE_URL absente : assistant NON validé (SKIPPÉ).");

// Mercredi 25 novembre 2026, 18 h à Paris (heure murale).
const NOW = new Date("2026-11-25T18:00:00.000Z");

describe.skipIf(!TEST_DATABASE_URL)("assistant : Postgres local", () => {
  let db: import("@prisma/client").PrismaClient;
  let service: typeof import("./service");
  let action: typeof import("@/app/assistant/actions").askAssistantAction;
  let createSession: typeof import("@/app/sessions/actions/session-lifecycle").createSession;
  const ids: Record<string, string> = {};
  let run = 0;
  const ask = (text: string, over: { userId?: string; communityId?: string | null } = {}) =>
    service.askAssistant({ userId: ids.alice, communityId: ids.on, text, now: NOW, ...over });
  async function user(name: string, community: string | null, status: "ACTIVE" | "REMOVED" = "ACTIVE") {
    // Identifiant neuf à chaque test : la limite de débit en mémoire est par personne.
    const created = await db.user.create({ data: { id: `${name}-${run}`, discordId: `${name}-${run}`, discordName: name[0].toUpperCase() + name.slice(1) } });
    ids[name] = created.id;
    if (community) await db.membership.create({ data: { userId: created.id, communityId: community, status, joinedAt: new Date("2026-01-01") } });
  }
  async function game(key: string, name: string, owners: string[], capacity: { minPlayers?: number; maxPlayers?: number } = {}) {
    ids[key] = (await db.game.create({ data: { name, source: "MANUAL", addedById: ids.alice, ...capacity } })).id;
    await db.userGame.createMany({ data: owners.map((owner) => ({ userId: ids[owner], gameId: ids[key], owned: true })) });
  }

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    service = await import("./service");
    action = (await import("@/app/assistant/actions")).askAssistantAction;
    ({ createSession } = await import("@/app/sessions/actions/session-lifecycle"));
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  beforeEach(async () => {
    run += 1;
    vi.clearAllMocks();
    for (const name of ["ASSISTANT_ENABLED", "WHO_PLAYS_TONIGHT_ENABLED", "PROFILE_VISIBILITY_ENABLED", "COMMUNITY_ISOLATION_ENABLED"]) vi.stubEnv(name, "true");
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "false");
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Réseau interdit dans cette intégration."); }));
    await db.$executeRawUnsafe(`TRUNCATE "NotificationDelivery", "NotificationEvent", "CreationIntent", "RateLimitWindow", "Session", "User", "Game", "Community" CASCADE`);
    ids.on = (await db.community.create({ data: { slug: "default", name: "Ici", status: "ACTIVE", playerClassifiedsEnabled: true } })).id;
    ids.off = (await db.community.create({ data: { slug: "ailleurs", name: "Ailleurs", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    for (const name of ["alice", "paul", "zoé", "fantôme"]) await user(name, ids.on);
    await user("parti", ids.on, "REMOVED");
    await user("étranger", ids.off);
    await db.userProfileVisibility.create({ data: { userId: ids["fantôme"], visibility: "HIDDEN" } });
    await game("lethal", "Lethal Company", ["alice", "paul", "zoé"], { minPlayers: 1, maxPlayers: 4 });
    await game("duo", "It Takes Two", ["alice", "paul", "zoé"], { minPlayers: 2, maxPlayers: 2 });
    await game("solo", "Celeste", ["alice"]);
    await game("secret", "Projet Zomboid", ["fantôme"]);
    await game("dehors", "Factorio", ["étranger", "parti"]);
  });

  it("interrupteur éteint : aucune réponse, ni par l'action ni par le service", async () => {
    vi.stubEnv("ASSISTANT_ENABLED", "false");
    currentUser.mockResolvedValue({ id: ids.alice });
    activeCommunity.mockResolvedValue(ids.on);
    expect(await ask("soirée lethal company")).toMatchObject({ kind: "error", message: expect.stringContaining("pas ouvert") });
    expect(await action("soirée lethal company")).toMatchObject({ kind: "error" });
  });

  it("prépare la soirée demandée sans rien écrire", async () => {
    expect(await ask("soirée Lethal Company vendredi 21h avec Paul et Zoé")).toMatchObject({
      kind: "session", game: "Lethal Company", guests: ["Paul", "Zoé"],
      draft: { gameId: ids.lethal, date: "2026-11-27", time: "21:00", guestIds: [ids.paul, ids["zoé"]], questions: [], notes: [] },
    });
    expect([await db.session.count(), await db.notificationEvent.count(), await db.creationIntent.count(), await db.serverErrorLog.count()]).toEqual([0, 0, 0, 0]);
  });

  it("un joueur masqué, parti ou d'un autre serveur est indistinct d'un inconnu ; leurs jeux aussi", async () => {
    for (const name of ["Fantôme", "Parti", "Étranger", "Inconnu"]) {
      const reply = await ask(`soirée lethal company vendredi 21h avec ${name}`);
      expect(reply).toMatchObject({ kind: "session", guests: [], draft: { guestIds: [], notes: [expect.stringContaining("Je ne trouve pas")] } });
      expect(JSON.stringify(reply)).not.toContain(ids[name.toLowerCase()] ?? "jamais");
    }
    for (const name of ["Projet Zomboid", "Factorio"]) expect(await ask(`soirée ${name} vendredi 21h`)).toMatchObject({ kind: "session", game: null, draft: { gameId: null } });
    expect((await service.listAssistantGames(ids.alice, ids.on)).map(({ name }) => name)).toEqual(["Celeste", "It Takes Two", "Lethal Company"]);
    expect(await ask("à quoi on joue avec Fantôme ?")).toMatchObject({ kind: "play", games: [], text: expect.stringContaining("Je ne trouve pas") });
  });

  it("refuse un serveur dont on n'est pas membre", async () => {
    for (const communityId of [ids.off, "inexistant", null]) expect(await ask("soirée ce soir", { communityId })).toMatchObject({ kind: "error" });
    expect(await ask("soirée ce soir", { userId: ids.parti })).toMatchObject({ kind: "error" });
  });

  it("ne propose que des jeux communs adaptés au nombre de joueurs", async () => {
    const names = async (text: string) => { const reply = await ask(text); return reply.kind === "play" ? reply.games.map(({ name }) => name).sort() : reply; };
    expect(await names("à quoi on joue avec Paul ?")).toEqual(["It Takes Two", "Lethal Company"]);
    expect(await names("à quoi on joue avec Paul et Zoé ?")).toEqual(["Lethal Company"]);
    expect(await names("à quoi on joue à 4 avec Paul ?")).toEqual(["Lethal Company"]);
    expect(await names("à quoi on joue à 5 avec Paul ?")).toEqual([]);
    expect(await names("à quoi on joue avec Paul, sans Lethal Company ?")).toEqual(["It Takes Two"]);
  });

  it("sans nom, prend les personnes disponibles ce soir, jamais un joueur masqué", async () => {
    expect(await ask("à quoi on joue ce soir ?")).toMatchObject({ kind: "play", games: [], text: expect.stringContaining("Personne d’autre") });
    // Mercredi = 3.
    for (const name of ["paul", "fantôme"]) await db.weeklyAvailability.create({ data: { userId: ids[name], dayOfWeek: 3, startTime: "20:00", endTime: "23:30" } });
    const reply = await ask("à quoi on joue ce soir ?");
    expect(reply).toMatchObject({ kind: "play", text: expect.stringContaining("Dispos ce soir : Paul.") });
    expect(JSON.stringify(reply)).not.toContain("Fantôme");
    if (reply.kind === "play") expect(reply.games[0].prepareHref).toContain("date=2026-11-25");
  });

  it("« ce soir sans Paul » ne compte pas Paul, même disponible", async () => {
    for (const name of ["paul", "zoé"]) await db.weeklyAvailability.create({ data: { userId: ids[name], dayOfWeek: 3, startTime: "20:00", endTime: "23:30" } });
    const reply = await ask("à quoi on joue ce soir sans Paul ?");
    expect(reply).toMatchObject({ kind: "play", text: expect.stringContaining("Dispos ce soir : Zoé.") });
    expect(JSON.stringify(reply)).not.toContain(ids.paul);
  });

  it("un lien venu d'un autre serveur ne laisse rien créer ici", async () => {
    currentUser.mockResolvedValue(await db.user.findUnique({ where: { id: ids.alice } }));
    activeCommunity.mockResolvedValue(ids.on);
    const { default: Page } = await import("@/app/assistant/page");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const html = async (serveur: string) => renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ soiree: "1", jeu: ids.lethal, avec: ids.paul, serveur }) }));
    expect(await html(ids.on)).toContain("Créer la soirée</button>");
    for (const serveur of [ids.off, "inconnu"]) {
      const other = await html(serveur);
      expect(other).toContain("autre serveur");
      expect(other).not.toContain("Créer la soirée");
      expect(other).not.toContain('name="gameId"');
    }
  });

  it("borne le texte et le débit", async () => {
    expect(await ask("a".repeat(301))).toMatchObject({ kind: "error", message: expect.stringContaining("300") });
    expect(await ask("   ")).toMatchObject({ kind: "error" });
    for (let i = 0; i < 20; i++) expect((await ask("aide")).kind).toBe("help");
    expect((await ask("aide")).kind).toBe("error");
    expect((await ask("aide", { userId: ids.paul })).kind).toBe("help");
  });

  it("l'action ignore un corps falsifié et une personne déconnectée", async () => {
    currentUser.mockResolvedValue(null);
    expect(await action("soirée ce soir")).toMatchObject({ kind: "error", message: expect.stringContaining("Reconnecte-toi") });
    currentUser.mockResolvedValue({ id: ids.alice });
    activeCommunity.mockResolvedValue(ids.on);
    for (const value of [null, 12, { text: "soirée" }, ["soirée"]]) expect(await action(value)).toMatchObject({ kind: "error" });
  });

  it("la confirmation en double (même formulaire) ne crée qu'une soirée", async () => {
    currentUser.mockResolvedValue(await db.user.findUnique({ where: { id: ids.alice } }));
    activeCommunity.mockResolvedValue(ids.on);
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const reply = await ask(`soirée lethal company le ${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)} à 21h avec Paul`);
    if (reply.kind !== "session") throw new Error("brouillon attendu");
    const form = new FormData();
    form.set("creationKey", crypto.randomUUID());
    form.set("date", reply.draft.date!); form.set("time", reply.draft.time!); form.set("gameId", reply.draft.gameId!);
    for (const id of reply.draft.guestIds) form.append("notifyUserId", id);
    const results = await Promise.allSettled([createSession(form), createSession(form)]);
    for (const result of results) expect(String((result as PromiseRejectedResult).reason)).toMatch(/REDIRECT:\/sessions\/[^?]+/);
    const sessions = await db.session.findMany({ include: { invites: true, proposals: true } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ communityId: ids.on, createdById: ids.alice, proposals: [{ gameId: ids.lethal }], invites: [{ userId: ids.paul }] });
    expect(sessions[0].date.toISOString()).toBe(`${day}T21:00:00.000Z`);
  });
});
