import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Mode lecture seule (H03), preuve d'exhaustivité : CHAQUE fonction exportée d'un fichier « use server » et CHAQUE verbe de
 * CHAQUE route API est réellement appelé, contre un PostgreSQL dont les connexions sont en lecture seule
 * (`default_transaction_read_only`). Un nouveau fichier est pris en compte tout seul.
 */
const state = vi.hoisted(() => ({ discordId: "h03-lecteur", headers: new Headers() }));
vi.mock("@/auth", () => ({
  auth: async () => ({ user: { discordId: state.discordId, sessionCreatedAt: Date.now() } }),
  signIn: vi.fn(), signOut: vi.fn(),
  handlers: { GET: async () => new Response("lecture"), POST: async () => new Response("ecriture") },
}));
vi.mock("next/headers", () => ({
  headers: async () => state.headers,
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: vi.fn(), delete: vi.fn() }),
}));
const blob = vi.hoisted(() => ({ put: vi.fn(), del: vi.fn(), get: vi.fn(async () => null), list: vi.fn(), head: vi.fn() }));
vi.mock("@vercel/blob", () => blob);

const SRC = join(__dirname, "..");
const files = (readdirSync(SRC, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !entry.name.includes(".test."))
  .map((entry) => join(entry.parentPath, entry.name));
const source = (file: string) => readFileSync(file, "utf8");
const name = (file: string) => relative(SRC, file);
const ACTION_FILES = files.filter((file) => /^\s*["']use server["'];?\s*$/m.test(source(file).split(/^import /m)[0]));
const ROUTE_FILES = files.filter((file) => name(file).startsWith("app/api/") && file.endsWith("route.ts"));

/** Actions qui ne font que lire et restent ouvertes pendant la pause. Toute autre action doit être refusée. */
const READING_ACTIONS = new Set([
  "app/chat/actions.ts#getChatMessagesAction",
  "app/jouer-maintenant/actions.ts#getInstantSessionViewAction",
  "app/sessions/actions/suggest-slots.ts#suggestSessionSlotsAction",
  // Appelée par la page sans clic : ne fait rien pendant la pause, sans message.
  "app/bibliotheque/actions.ts#enrichGamesForCoopFilter",
]);
/** Routes qui répondent encore : aucune n'écrit. Toute autre route doit répondre 303 (navigateur) ou 503. */
const READING_ROUTES = new Set([
  "app/api/auth/[...nextauth]/route.ts#GET", // session et jetons CSRF ; connexion refusée, voir read-only.test.ts
  "app/api/calendrier/export/route.ts#GET",
  "app/api/calendrier/feed/[token]/route.ts#GET",
  "app/api/csp-report/route.ts#POST", // journal texte seulement
  "app/api/discord/activity/votes/route.ts#GET",
  "app/api/discord/interactions/route.ts#POST", // réponse privée de pause, voir read-only.test.ts
  "app/api/health/route.ts#GET",
  "app/api/igdb/search/route.ts#GET",
  "app/api/profile-banner/[userId]/route.ts#GET",
  "app/api/secours/copie/route.ts#GET", // ne lit qu'une date ; n'existe que pendant la pause
  "app/api/sessions/[sessionId]/media/[mediaId]/route.ts#GET",
  "app/api/tower/proof-image/[communityId]/[attemptId]/[index]/route.ts#GET",
]);

/** Formulaire où chaque champ porte un identifiant plausible : une entrée refusée avant la session ne prouverait rien. */
class FilledForm extends FormData {
  override get() { return "clh03lecture0000000000001"; }
}

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!TEST_DATABASE_URL) console.warn("[read-only.integration] TEST_DATABASE_URL absente — test ignoré.");

describe.skipIf(!TEST_DATABASE_URL)("mode lecture seule (Postgres isolé)", () => {
  const writable = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
  const SLUG = "h03-lecture";
  const fetchMock = vi.fn(async () => new Response(null, { status: 401 }));

  let createdDefault = false;
  beforeAll(async () => {
    // Un site en service a toujours sa communauté par défaut : la pause ne la crée pas.
    createdDefault = (await writable.community.createMany({ data: [{ slug: "default", name: "GameNight", status: "ACTIVE" }], skipDuplicates: true })).count > 0;
    const community = await writable.community.upsert({
      where: { slug: SLUG }, update: { status: "ACTIVE" }, create: { slug: SLUG, name: "Lecture", status: "ACTIVE", discordGuildId: "930000000000000001" },
    });
    const user = await writable.user.upsert({
      where: { discordId: state.discordId }, update: {}, create: { discordId: state.discordId, discordName: "Lecteur", role: "ADMIN" },
    });
    await writable.membership.upsert({
      where: { communityId_userId: { communityId: community.id, userId: user.id } }, update: {}, create: { communityId: community.id, userId: user.id },
    });

    const url = new URL(TEST_DATABASE_URL!);
    vi.stubEnv("TEST_DATABASE_URL", `${url}${url.search ? "&" : "?"}options=-c%20default_transaction_read_only%3Don`);
    // Toutes les fonctions allumées : une action éteinte s'arrêterait avant la pause et ne prouverait rien.
    for (const flag of new Set(files.flatMap((file) => source(file).match(/\b[A-Z][A-Z0-9_]*_ENABLED\b/g) ?? []))) vi.stubEnv(flag, "true");
    for (const secret of ["CRON_SECRET", "FORCE_RELOGIN_SECRET", "HEALTH_CHECK_SECRET", "DISCORD_COMMAND_REGISTRATION_SECRET"]) vi.stubEnv(secret, "secret");
    vi.stubEnv("READ_ONLY_MODE", "true");
    delete (globalThis as { prisma?: unknown }).prisma;
    vi.stubGlobal("fetch", fetchMock);
  }, 30_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    delete (globalThis as { prisma?: unknown }).prisma;
    await writable.membership.deleteMany({ where: { user: { discordId: state.discordId } } });
    await writable.communityMemberStats.deleteMany({ where: { user: { discordId: state.discordId } } });
    await writable.user.deleteMany({ where: { discordId: state.discordId } });
    await writable.community.deleteMany({ where: { slug: { in: createdDefault ? [SLUG, "default"] : [SLUG] } } });
    await writable.$disconnect();
  });

  beforeEach(() => { fetchMock.mockClear(); });

  describe("base en lecture seule", () => {
    it("PostgreSQL refuse lui-même une écriture sur ces connexions (le banc d'essai est réel)", async () => {
      const raw = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
      await expect(raw.user.updateMany({ data: { discordName: "non" } })).rejects.toThrow(/read-only transaction/);
      await raw.$disconnect();
    });

    it("le client de l'application refuse avant PostgreSQL : modèles, SQL brut, verrous et transactions", async () => {
      const { prisma } = await import("@/lib/prisma");
      const { scopedPrisma } = await import("@/lib/community-scoped-client");
      const refused = { digest: "GN_READ_ONLY" };
      const where = { discordId: state.discordId };
      await expect(prisma.user.create({ data: { discordId: "x", discordName: "x" } })).rejects.toMatchObject(refused);
      await expect(prisma.user.update({ where, data: { discordName: "x" } })).rejects.toMatchObject(refused);
      await expect(prisma.user.upsert({ where, update: {}, create: { discordId: "x", discordName: "x" } })).rejects.toMatchObject(refused);
      await expect(prisma.user.deleteMany()).rejects.toMatchObject(refused);
      await expect(prisma.$executeRaw`SELECT 1`).rejects.toMatchObject(refused);
      await expect(prisma.$executeRawUnsafe("SELECT 1")).rejects.toMatchObject(refused);
      await expect(prisma.$queryRaw`SELECT "id" FROM "User" WHERE "discordId" = ${"x"} FOR UPDATE`).rejects.toMatchObject(refused);
      await expect(prisma.$queryRawUnsafe("SELECT 1")).rejects.toMatchObject(refused);
      await expect(prisma.$queryRawUnsafe('UPDATE "User" SET "discordName" = $1 RETURNING "id"', "x")).rejects.toMatchObject(refused);
      await expect(prisma.$transaction(async (tx) => { await tx.user.findMany({ take: 1 }); return tx.user.deleteMany(); })).rejects.toMatchObject(refused);
      await expect(prisma.$transaction(async (tx) => tx.$queryRaw`SELECT pg_advisory_xact_lock(1)`)).rejects.toMatchObject(refused);
      await expect(prisma.$transaction([prisma.user.deleteMany()])).rejects.toMatchObject(refused);
      await expect(scopedPrisma(null).session.deleteMany()).rejects.toMatchObject(refused);
    });

    it("un verrou de lecture (FOR SHARE) est retiré : la page qui relit un droit d'accès s'affiche", async () => {
      const { prisma } = await import("@/lib/prisma");
      const rows = await prisma.$transaction(async (tx) => tx.$queryRaw`
        SELECT c.id FROM "Community" c JOIN "Membership" m ON m."communityId" = c.id WHERE c."slug" = ${SLUG} FOR SHARE OF m, c`);
      expect(rows).toHaveLength(1);
      expect(await prisma.$queryRaw`SELECT id FROM "Community" WHERE slug = ${SLUG} FOR KEY SHARE SKIP LOCKED`).toHaveLength(1);
    });

    it("les lectures passent, SQL brut et transactions compris", async () => {
      const { prisma } = await import("@/lib/prisma");
      expect(await prisma.user.findUnique({ where: { discordId: state.discordId } })).not.toBeNull();
      expect(await prisma.$queryRaw`SELECT "updatedAt" AS "update" FROM "Community" WHERE "slug" = ${SLUG}`).toHaveLength(1);
      expect(await prisma.$transaction(async (tx) => tx.user.count({ where: { discordId: state.discordId } }))).toBe(1);
    });
  });

  describe("échéances traitées pendant l'affichage d'une page", () => {
    it("une soirée, une roulette et une partie échues restent telles quelles, sans erreur", async () => {
      const community = await writable.community.findUniqueOrThrow({ where: { slug: SLUG } });
      const user = await writable.user.findUniqueOrThrow({ where: { discordId: state.discordId } });
      const past = new Date(Date.now() - 24 * 3_600_000);
      const own = { communityId: community.id, createdById: user.id };
      const game = await writable.game.create({ data: { name: "H03", source: "MANUAL", addedById: user.id } });
      const session = await writable.session.create({ data: { ...own, date: past, votingDeadline: past, status: "VOTING" } });
      const roulette = await writable.roulette.create({ data: { ...own, scheduledAt: past, deadline: past } });
      const instant = await writable.instantSession.create({ data: { ...own, gameId: game.id, createdAt: past, expiresAt: past } });
      const ended = await writable.instantSession.create({ data: { ...own, gameId: game.id, createdAt: past, expiresAt: past, endedAt: past, status: "ENDED", presence: { create: { userId: user.id, startedAt: past, endedAt: new Date() } } } });
      try {
        const { closeSessionIfDue } = await import("@/lib/sessions");
        const { spinRouletteIfDue } = await import("@/lib/roulette");
        const { getInstantSessionView, listActiveInstantSessions } = await import("@/lib/instant-sessions");
        const { listGroupAchievements } = await import("@/lib/group-achievements");
        const { getCurrentWeeklyChallengeForViewer } = await import("@/lib/weekly-challenges");
        const { ensureMissionsForUser } = await import("@/lib/missions/mission-service");
        await closeSessionIfDue(session.id);
        await spinRouletteIfDue(roulette.id);
        await listActiveInstantSessions(user.id);
        expect(await getInstantSessionView(ended.id, user.id)).not.toBeNull();
        expect(await getCurrentWeeklyChallengeForViewer(user.id)).toBeNull();
        expect(await listGroupAchievements(user.id)).toEqual([]);
        expect(await ensureMissionsForUser(user.id, community.id, new Date(), { tcgUsable: true })).toEqual({ ok: true, created: 0 });
        expect((await writable.session.findUniqueOrThrow({ where: { id: session.id } })).status).toBe("VOTING");
        expect((await writable.roulette.findUniqueOrThrow({ where: { id: roulette.id } })).status).toBe("OPEN");
        expect((await writable.instantSession.findUniqueOrThrow({ where: { id: instant.id } })).status).toBe("ACTIVE");
      } finally {
        await writable.instantSession.deleteMany({ where: { id: { in: [instant.id, ended.id] } } });
        await writable.roulette.delete({ where: { id: roulette.id } });
        await writable.session.delete({ where: { id: session.id } });
        await writable.game.delete({ where: { id: game.id } });
      }
    });

    it("un défi Tower sans code de preuve s'affiche et n'en reçoit pas", async () => {
      const community = await writable.community.update({ where: { slug: SLUG }, data: { towerChallengesEnabled: true } });
      const user = await writable.user.findUniqueOrThrow({ where: { discordId: state.discordId } });
      const assignedAt = new Date();
      const content = { communityId: community.id, title: "Défi", instructions: "Joue", rewardFloors: 1 };
      const definition = await writable.towerChallengeDefinition.create({ data: content });
      const own = { ...content, userId: user.id, definitionId: definition.id, assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * 3_600_000) };
      await writable.towerChallengeProgress.create({ data: { communityId: community.id, userId: user.id } });
      await writable.towerChallengeAttempt.createMany({ data: [
        { ...own, requestKey: "en-cours", status: "ASSIGNED" },
        { ...own, requestKey: "refusee", status: "REJECTED", rejectedAt: new Date() },
      ] });
      try {
        const { getTowerChallengeState } = await import("@/lib/tower-challenges");
        const shown = await getTowerChallengeState({ communityId: community.id, userId: user.id });
        expect(shown).toMatchObject({ status: "STATE", floor: "1" });
        expect("attempts" in shown && shown.attempts.map((attempt) => [attempt.status, attempt.proofCode]).sort()).toEqual([["ASSIGNED", null], ["REJECTED", null]]);
        expect(await writable.towerChallengeAttempt.count({ where: { communityId: community.id, proofCode: null } })).toBe(2);
      } finally {
        await writable.towerChallengeAttempt.deleteMany({ where: { communityId: community.id } });
        await writable.towerChallengeDefinition.delete({ where: { id: definition.id } });
        await writable.towerChallengeProgress.deleteMany({ where: { communityId: community.id } });
      }
    });

    it("l'Activity affiche les votes de moins de 24 h et laisse les anciens en place", async () => {
      const community = await writable.community.findUniqueOrThrow({ where: { slug: SLUG } });
      const user = await writable.user.findUniqueOrThrow({ where: { discordId: state.discordId } });
      const { wallClockNow } = await import("@/lib/wallclock");
      const game = await writable.game.create({ data: { name: "H03 votes", source: "MANUAL", isCoop: true, addedById: user.id } });
      const session = await writable.session.create({ data: { communityId: community.id, createdById: user.id, date: wallClockNow(), status: "SCHEDULED" } });
      const instanceId = createHash("sha256").update(JSON.stringify([community.id, "h03", session.id])).digest("hex");
      await writable.discordActivityGameVote.create({ data: { instanceId, communityId: community.id, userId: user.id, gameId: game.id, updatedAt: new Date(Date.now() - 25 * 3_600_000) } });
      const headers = { authorization: "Bearer x", "x-discord-activity-instance": "h03" };
      const read = async () => {
        fetchMock.mockResolvedValueOnce(Response.json({ id: state.discordId }));
        const { GET } = await import("@/app/api/discord/activity/votes/route");
        const response = await GET(new Request("https://gamenight.test/api/discord/activity/votes", { headers }));
        const body = await response.json();
        return [response.status, body.todaySession?.id, body.selectedGameId, body.games.find((row: { id: string }) => row.id === game.id)?.votes];
      };
      try {
        expect(await read()).toEqual([200, session.id, null, 0]);
        expect(await writable.discordActivityGameVote.count({ where: { instanceId } })).toBe(1);
        await writable.discordActivityGameVote.updateMany({ where: { instanceId }, data: { updatedAt: new Date() } });
        expect(await read()).toEqual([200, session.id, game.id, 1]);
      } finally {
        await writable.discordActivityGameVote.deleteMany({ where: { instanceId } });
        await writable.session.delete({ where: { id: session.id } });
        await writable.game.delete({ where: { id: game.id } });
      }
    });
  });

  describe("aucune action serveur n'échappe à la pause", () => {
    it("toutes les formes de fichier sont trouvées", () => {
      expect(ACTION_FILES.length).toBeGreaterThan(80);
      // Actions écrites dans une page : seulement connexion et déconnexion (signIn est refusé dans src/auth.ts).
      const inline = files.filter((file) => !ACTION_FILES.includes(file) && /^\s+["']use server["'];?/m.test(source(file)));
      for (const file of inline) {
        const bodies = source(file).split(/["']use server["'];?/).slice(1).map((body) => body.slice(0, body.indexOf("}}")));
        for (const body of bodies) expect(body, name(file)).toMatch(/^\s*(\/\/.*\s*)*await sign(In|Out)\(/);
      }
    });

    it.each(ACTION_FILES.map((file) => [name(file), file]))("%s", async (label, file) => {
      state.headers = new Headers({ "next-action": "x", referer: "https://gamenight.test/sessions?tab=history" });
      const loaded = (await import(/* @vite-ignore */ file)) as Record<string, unknown>;
      const escaped: string[] = [];
      for (const [key, action] of Object.entries(loaded)) {
        if (typeof action !== "function" || READING_ACTIONS.has(`${label}#${key}`)) continue;
        const result = await Promise.resolve().then(() => action(new FilledForm(), new FilledForm())).then(
          (value: unknown) => `réponse ${JSON.stringify(value)}`,
          (error: { digest?: string; message?: string }) => error.digest ?? `erreur ${error.message}`,
        );
        if (!/^NEXT_REDIRECT;replace;\/sessions\?tab=history&pause=\d+;/.test(result)) escaped.push(`${key} : ${result}`);
      }
      expect(escaped).toEqual([]);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(blob.put.mock.calls.length + blob.del.mock.calls.length).toBe(0);
    }, 30_000);

    it("les actions de lecture répondent sans écrire", async () => {
      state.headers = new Headers({ "next-action": "x" });
      for (const entry of READING_ACTIONS) {
        const [file, key] = entry.split("#");
        const loaded = (await import(/* @vite-ignore */ join(SRC, file))) as Record<string, (...args: unknown[]) => Promise<unknown>>;
        await expect(loaded[key](key === "enrichGamesForCoopFilter" ? ["x"] : "x"), entry).resolves.not.toThrow();
      }
    });
  });

  describe("aucune route API n'échappe à la pause", () => {
    it("la liste des routes ouvertes ne contient rien de périmé", () => {
      const known = new Set(ROUTE_FILES.flatMap((file) => ["GET", "POST", "PUT", "PATCH", "DELETE"].map((verb) => `${name(file)}#${verb}`)));
      expect(ROUTE_FILES.length).toBeGreaterThan(40);
      expect([...READING_ROUTES].filter((entry) => !known.has(entry))).toEqual([]);
    });

    it("la sonde de santé répond : le site de secours n'est pas déclaré en panne", async () => {
      const { GET } = await import("@/app/api/health/route");
      const response = await GET(new Request("https://gamenight.test/api/health", { headers: { authorization: "Bearer secret" } }));
      expect([response.status, await response.json()]).toEqual([200, { ok: true, db: "ok" }]);
    });

    it.each(ROUTE_FILES.map((file) => [name(file), file]))("%s", async (label, file) => {
      state.headers = new Headers();
      const loaded = (await import(/* @vite-ignore */ file)) as Record<string, unknown>;
      for (const verb of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
        const handler = loaded[verb];
        if (typeof handler !== "function") continue;
        fetchMock.mockClear();
        const request = new NextRequest(`https://gamenight.test/${label.replace(/^app\//, "").replace("/route.ts", "")}?q=zelda`, {
          method: verb, headers: { authorization: "Bearer secret" }, ...(verb === "GET" ? {} : { body: "{}" }),
        });
        const params = Promise.resolve({ token: "x", userId: "x", sessionId: "x", mediaId: "x", communityId: "x", attemptId: "x", index: "0", nextauth: ["session"] });
        const response = (await handler(request, { params })) as Response;
        if (READING_ROUTES.has(`${label}#${verb}`)) expect(response.status, verb).not.toBe(500);
        else {
          expect([303, 503], `${verb} ${label} : ${response.status}`).toContain(response.status);
          expect(fetchMock, `${verb} ${label}`).not.toHaveBeenCalled();
        }
      }
    }, 30_000);
  });
});
