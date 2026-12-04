import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Lien direct `/sessions/[id]` d'une soirée PUBLIC / APPLICATION (constat Production 03-04/12 :
 * un membre actif non invité voyait la soirée dans « Soirées ouvertes » mais son lien répondait 404).
 *
 * Matrice 3 visibilités × 3 profils (invité actif, membre actif non invité, membre d'une autre
 * communauté) sur les deux lectures utilisées par la page : `getSessionAccessRole` (contenu des
 * invités) et `getDiscoverableSessionPreview` (vue d'ouverture). Plus une candidature déposée
 * depuis la vue d'ouverture. Aucune date fixe : tout est relatif à l'horloge murale.
 *
 * Nécessite `TEST_DATABASE_URL`. Suite entièrement SKIPPÉE si absente.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  return { prisma: new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) };
});
vi.mock("@/lib/notifications", () => ({ createNotification: vi.fn(async () => undefined) }));

if (!TEST_DATABASE_URL) {
  console.warn(
    "[session-direct-link.integration.test] TEST_DATABASE_URL absente — suite SKIPPÉE. " +
      "L'accès par lien direct aux soirées ouvertes n'est PAS validé par cette exécution."
  );
}

type Visibility = "PRIVATE" | "PUBLIC" | "APPLICATION";
type Profile = "guest" | "member" | "outsider";

describe.skipIf(!TEST_DATABASE_URL)("lien direct d'une soirée ouverte (intégration Postgres)", () => {
  let db: import("@prisma/client").PrismaClient;
  let access: typeof import("./session-access");
  let apps: typeof import("./session-applications");
  let wall: typeof import("./wallclock");

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as import("@prisma/client").PrismaClient;
    access = await import("./session-access");
    apps = await import("./session-applications");
    wall = await import("./wallclock");
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    vi.stubEnv("SESSION_VISIBILITY_ENABLED", "true");
    await db.$executeRawUnsafe(
      `TRUNCATE "SessionApplication", "SessionDiscordSpace", "SessionSeat", "SessionInvite", "Vote", "Proposal", "Session", "Game", "User" CASCADE`
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  let counter = 0;
  const run = Math.random().toString(36).slice(2, 8);
  const uniq = (label: string) => `${label}-${run}-${++counter}`;

  async function defaultCommunityId() {
    const community = await db.community.upsert({
      where: { slug: "default" },
      create: { slug: "default", name: "Défaut", status: "ACTIVE" },
      update: { status: "ACTIVE" },
      select: { id: true },
    });
    return community.id;
  }

  async function makeUser(communityId: string) {
    const id = uniq("user");
    const user = await db.user.create({ data: { discordId: id, discordName: id } });
    await db.membership.create({ data: { communityId, userId: user.id, status: "ACTIVE" } });
    return user;
  }

  async function makeScene() {
    const communityId = await defaultCommunityId();
    const other = await db.community.create({ data: { slug: uniq("autre"), name: "Autre", status: "ACTIVE" } });
    const creator = await makeUser(communityId);
    const users: Record<Profile, { id: string }> = {
      guest: await makeUser(communityId),
      member: await makeUser(communityId),
      outsider: await makeUser(other.id),
    };
    const sessions = {} as Record<Visibility, { id: string }>;
    for (const visibility of ["PRIVATE", "PUBLIC", "APPLICATION"] as const) {
      sessions[visibility] = await db.session.create({
        data: {
          date: new Date(wall.wallClockNow().getTime() + 2 * 24 * 3_600_000),
          createdById: creator.id,
          communityId,
          status: "VOTING",
          visibility,
          name: `Soirée ${visibility}`,
        },
        select: { id: true },
      });
      await db.sessionInvite.create({
        data: { sessionId: sessions[visibility].id, userId: users.guest.id, invitedById: creator.id, status: "ACTIVE" },
      });
    }
    return { creator, users, sessions };
  }

  // Attendu de la page : "content" = vue complète, "preview" = vue d'ouverture, "404".
  const EXPECTED: Record<Visibility, Record<Profile, "content" | "preview" | "404">> = {
    PRIVATE: { guest: "content", member: "404", outsider: "404" },
    PUBLIC: { guest: "content", member: "preview", outsider: "404" },
    APPLICATION: { guest: "content", member: "preview", outsider: "404" },
  };

  async function pageOutcome(userId: string, sessionId: string) {
    if (await access.getSessionAccessRole(userId, sessionId)) return "content";
    return (await apps.getDiscoverableSessionPreview(userId, sessionId)) ? "preview" : "404";
  }

  it("matrice 3 visibilités × 3 profils : contenu aux invités, vue d'ouverture aux membres pour PUBLIC/APPLICATION, 404 sinon", async () => {
    const { users, sessions } = await makeScene();
    const actual = {} as Record<Visibility, Record<Profile, string>>;
    for (const visibility of ["PRIVATE", "PUBLIC", "APPLICATION"] as const) {
      actual[visibility] = {} as Record<Profile, string>;
      for (const profile of ["guest", "member", "outsider"] as const) {
        actual[visibility][profile] = await pageOutcome(users[profile].id, sessions[visibility].id);
      }
    }
    expect(actual).toEqual(EXPECTED);
  });

  it("la vue d'ouverture n'expose que les informations minimales (ni invités ni contenu)", async () => {
    const { users, sessions } = await makeScene();
    const preview = await apps.getDiscoverableSessionPreview(users.member.id, sessions.APPLICATION.id);
    expect(preview).not.toBeNull();
    expect(Object.keys(preview!).sort()).toEqual([
      "applicationStatus", "attendanceCapacity", "confirmedCount", "date", "decidedGameName", "id", "name",
      "organizerName", "status", "visibility", "waitlistCount",
    ]);
    expect(preview!.visibility).toBe("APPLICATION");
    expect(preview!.name).toBe("Soirée APPLICATION");
  });

  it("flag éteint : lien direct d'une soirée stockée PUBLIC ou APPLICATION = 404 pour un non-invité", async () => {
    const { users, sessions } = await makeScene();
    vi.stubEnv("SESSION_VISIBILITY_ENABLED", "false");
    expect(await pageOutcome(users.member.id, sessions.PUBLIC.id)).toBe("404");
    expect(await pageOutcome(users.member.id, sessions.APPLICATION.id)).toBe("404");
    expect(await pageOutcome(users.guest.id, sessions.APPLICATION.id)).toBe("content");
  });

  it("soirée passée : plus de vue d'ouverture", async () => {
    const { users, sessions } = await makeScene();
    await db.session.update({
      where: { id: sessions.APPLICATION.id },
      data: { date: new Date(wall.wallClockNow().getTime() - 3_600_000) },
    });
    expect(await pageOutcome(users.member.id, sessions.APPLICATION.id)).toBe("404");
  });

  it("candidature déposée depuis la vue d'ouverture : PENDING affichée, toujours aucun accès au contenu", async () => {
    const { creator, users, sessions } = await makeScene();
    const before = await apps.getDiscoverableSessionPreview(users.member.id, sessions.APPLICATION.id);
    expect(before?.applicationStatus).toBeNull();

    expect(await apps.applyToSession(users.member.id, before!.id, "Je peux venir")).toEqual({ ok: true });

    const after = await apps.getDiscoverableSessionPreview(users.member.id, sessions.APPLICATION.id);
    expect(after?.applicationStatus).toBe("PENDING");
    expect(await access.getSessionAccessRole(users.member.id, sessions.APPLICATION.id)).toBeNull();

    // Acceptée par l'organisateur : le même lien ouvre désormais la vue complète.
    const application = await db.sessionApplication.findFirstOrThrow({
      where: { sessionId: sessions.APPLICATION.id, applicantId: users.member.id },
      select: { id: true },
    });
    expect(await apps.decideSessionApplication(creator.id, application.id, "ACCEPT")).toEqual({ ok: true });
    expect(await pageOutcome(users.member.id, sessions.APPLICATION.id)).toBe("content");
  });

  it("un membre d'une autre communauté ne peut ni voir ni candidater par le lien", async () => {
    const { users, sessions } = await makeScene();
    expect(await apps.applyToSession(users.outsider.id, sessions.APPLICATION.id, "")).toEqual({ ok: false, reason: "not_found" });
    expect(await db.sessionApplication.count()).toBe(0);
  });
});
