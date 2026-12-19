import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/discord-rest", () => ({ editSetupResponse: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[discord-session-autocomplete] Postgres absent : test SKIPPÉ.");

const APP = "100000000000000001";
const GUILD_A = "100000000000000002";
const GUILD_B = "100000000000000003";
const ME = "100000000000000004";
const OTHER = "100000000000000005";
const DAY = 86_400_000;

type Choices = { data: { choices: Array<{ name: string; value: string }> } };

/** Autocomplétion /soiree quitter, telle que Discord l'envoie (type 4). */
describe.skipIf(!TEST_DATABASE_URL)("/soiree quitter : choix proposés au joueur", () => {
  let db: import("@prisma/client").PrismaClient;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
  });
  afterAll(async () => {
    await db?.$disconnect();
  });
  beforeEach(async () => {
    vi.stubEnv("DISCORD_CLIENT_ID", APP);
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "true");
    await db.$executeRawUnsafe('TRUNCATE "User", "Game", "Community" CASCADE');
    (await import("./default-community")).resetDefaultCommunityIdCache();
    ids.a = (await db.community.create({ data: { slug: "a", name: "Communauté A", status: "ACTIVE", discordGuildId: GUILD_A } })).id;
    ids.b = (await db.community.create({ data: { slug: "b", name: "Communauté B", status: "ACTIVE", discordGuildId: GUILD_B } })).id;
    ids.me = (await db.user.create({ data: { discordId: ME, discordName: "moi" } })).id;
    ids.other = (await db.user.create({ data: { discordId: OTHER, discordName: "Alex" } })).id;
    for (const userId of [ids.me, ids.other]) {
      for (const communityId of [ids.a, ids.b]) await db.membership.create({ data: { userId, communityId, status: "ACTIVE" } });
      await db.user.update({ where: { id: userId }, data: { activeCommunityId: ids.a } });
    }
  });

  async function makeSession(input: {
    communityId?: string;
    creator?: string;
    invited?: string[];
    inDays?: number;
    status?: "VOTING" | "SCHEDULED" | "DONE";
    game?: string;
  visibility?: "PRIVATE" | "PUBLIC" | "APPLICATION";
  attendanceCapacity?: number | null;
  }) {
    const creator = input.creator ?? ids.other;
    const session = await db.session.create({
      data: {
        communityId: input.communityId ?? ids.a,
        createdById: creator,
        status: input.status ?? "SCHEDULED",
        visibility: input.visibility ?? "PRIVATE",
        attendanceCapacity: input.attendanceCapacity ?? null,
        date: new Date(Date.now() + (input.inDays ?? 3) * DAY),
      },
    });
    if (input.game) {
      const game = await db.game.create({ data: { name: input.game, source: "MANUAL", addedById: creator } });
      await db.session.update({ where: { id: session.id }, data: { decidedGameId: game.id } });
    }
    for (const userId of input.invited ?? []) {
      await db.sessionInvite.create({ data: { sessionId: session.id, userId, invitedById: creator, status: "ACTIVE" } });
    }
    return session.id;
  }

  async function choices(query = "", guildId = GUILD_A, discordId = ME, mode = "quitter") {
    const { buildSessionAutocompleteResponse } = await import("./discord-session-autocomplete");
    const response = await buildSessionAutocompleteResponse(
      {
        type: 4,
        application_id: APP,
        guild_id: guildId,
        member: { user: { id: discordId } },
        data: { name: "soiree", options: [{ name: mode, options: [{ name: "soiree", focused: true, value: query }] }] },
      },
      String(Math.floor(Date.now() / 1000))
    );
    expect(response.status).toBe(200);
    return (response as unknown as { body: Choices }).body.data.choices;
  }

  it("propose les soirées où le joueur est invité ACTIF ou qu'il organise (avec le suffixe Annuler), non terminées, de la communauté de la guilde, triées par date", async () => {
    const later = await makeSession({ invited: [ids.me], inDays: 9, game: "Valheim" });
    const sooner = await makeSession({ invited: [ids.me], inDays: 2, game: "Deadlock" });
    await makeSession({ invited: [], inDays: 4, game: "Pas inscrit" });
    await makeSession({ invited: [ids.me], status: "DONE", inDays: 5, game: "Terminée" });
    await makeSession({ invited: [ids.me], inDays: -2, game: "Passée" });
    await makeSession({ invited: [ids.me], communityId: ids.b, game: "Autre communauté" });
    const organised = await makeSession({ creator: ids.me, game: "Organisée par moi", inDays: 3 });
    await makeSession({ creator: ids.me, game: "Organisée terminée", status: "DONE" });
    await makeSession({ creator: ids.me, game: "Organisée ailleurs", communityId: ids.b });
    await makeSession({ creator: ids.other, invited: [ids.other], game: "Organisée par un autre" });
    const revoked = await makeSession({ invited: [ids.me], inDays: 6, game: "Quittée" });
    await db.sessionInvite.updateMany({ where: { sessionId: revoked, userId: ids.me }, data: { status: "REVOKED", revokedAt: new Date() } });

    const result = await choices();
    expect(result.map((choice) => choice.value)).toEqual([sooner, organised, later]);
    expect(result[1].name).toContain("Organisée par moi");
    expect(result[1].name).toContain("tu l’organises : utilise Annuler");
    expect(result[0].name).not.toContain("tu l’organises");
    expect(result[0].name).toContain("Deadlock");
    expect(result[0].name).toMatch(/\d{2}/);
    for (const choice of result) expect(choice.name.length).toBeLessThanOrEqual(100);
  });

  it("l'autre guilde ne voit que ses propres soirées, et un inconnu ou un non-membre n'obtient rien", async () => {
    await makeSession({ invited: [ids.me], game: "A" });
    const inB = await makeSession({ invited: [ids.me], communityId: ids.b, game: "B" });
    expect((await choices("", GUILD_B)).map((choice) => choice.value)).toEqual([inB]);
    expect(await choices("", GUILD_A, "100000000000000099")).toEqual([]);
    expect(await choices("", "100000000000000098")).toEqual([]);
    await db.membership.update({ where: { communityId_userId: { communityId: ids.a, userId: ids.me } }, data: { status: "REMOVED" } });
    expect(await choices("", GUILD_A)).toEqual([]);
  });

  it("filtre par le texte saisi, sans accent ni casse", async () => {
    await makeSession({ invited: [ids.me], game: "Valheim", inDays: 2 });
    const deadlock = await makeSession({ invited: [ids.me], game: "Épique Deadlock", inDays: 3 });
    expect((await choices("epique")).map((choice) => choice.value)).toEqual([deadlock]);
    expect(await choices("zzz")).toEqual([]);
  });

  it("sépare les choix consultables, rejoignables, postulables, retirables et administrables", async () => {
    vi.stubEnv("SESSION_VISIBILITY_ENABLED", "true");
    const invitedPrivate = await makeSession({ invited: [ids.me], game: "Privé invité" });
    const privateUnknown = await makeSession({ game: "Privé inconnu" });
    const publicOpen = await makeSession({ visibility: "PUBLIC", game: "Public" });
    const publicFull = await makeSession({ visibility: "PUBLIC", game: "Public complet", attendanceCapacity: 1 });
    await db.sessionSeat.create({ data: { sessionId: publicFull, userId: ids.other, status: "CONFIRMED" } });
    const application = await makeSession({ visibility: "APPLICATION", game: "Candidature en attente" });
    const applicationOpen = await makeSession({ visibility: "APPLICATION", game: "Candidature ouverte" });
    const managed = await makeSession({ creator: ids.me, visibility: "APPLICATION", game: "À gérer" });
    const apps = await import("./session-applications");
    await apps.applyToSession(ids.me, application, "Je viens");
    await apps.applyToSession(ids.other, managed, "Accepte-moi");

    expect((await choices("", GUILD_A, ME, "voir")).map(choice => choice.value)).toEqual(expect.arrayContaining([invitedPrivate, publicOpen, publicFull, application, applicationOpen, managed]));
    expect((await choices("", GUILD_A, ME, "voir")).map(choice => choice.value)).not.toContain(privateUnknown);
    expect((await choices("", GUILD_A, ME, "rejoindre")).map(choice => choice.value)).toEqual(expect.arrayContaining([publicOpen, publicFull]));
    expect((await choices("", GUILD_A, ME, "rejoindre")).map(choice => choice.value)).not.toContain(application);
    expect((await choices("", GUILD_A, ME, "postuler")).map(choice => choice.value)).toEqual([applicationOpen]);
    expect((await choices("", GUILD_A, ME, "retirer-candidature")).map(choice => choice.value)).toEqual([application]);
    expect((await choices("", GUILD_A, ME, "admettre")).map(choice => choice.value)).toEqual([managed]);
  });

  it("plafonne à 25 choix, mais le filtre retrouve une soirée au-delà des 25 premières", async () => {
    for (let index = 0; index < 30; index += 1) {
      await makeSession({ invited: [ids.me], game: `Jeu ${index}`, inDays: 1 + index / 100 });
    }
    expect(await choices()).toHaveLength(25);
    const found = await choices("Jeu 29");
    expect(found).toHaveLength(1);
    expect(found[0].name).toContain("Jeu 29");
  });

  it("une référence tapée à la main reste vérifiée à l'exécution : seule une soirée du joueur peut être quittée", async () => {
    const mine = await makeSession({ invited: [ids.me], game: "Valheim" });
    const notMine = await makeSession({ invited: [], game: "Autre" });
    const organised = await makeSession({ creator: ids.me, game: "Organisée" });
    const { leaveSession } = await import("./discord-session-commands");
    expect(await leaveSession({ userId: ids.me, sessionId: notMine })).toBe("not_invited");
    expect(await leaveSession({ userId: ids.me, sessionId: organised })).toBe("creator");
    expect(await leaveSession({ userId: ids.me, sessionId: "reference-ancienne" })).toBe("missing");
    expect(await leaveSession({ userId: ids.me, sessionId: mine })).toBe("left");
    // Il ne reste que la soirée organisée par le joueur, signalée comme telle ; celle d'un autre joueur reste invisible.
    expect((await choices()).map((choice) => choice.value)).toEqual([organised]);
  });
});
