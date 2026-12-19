import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Sondage de disponibilités sur la fiche projet — intégration Postgres (TEST_DATABASE_URL, jamais Neon). */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  return { prisma: new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) };
});
vi.mock("@/lib/notifications", () => ({ createNotification: vi.fn(async () => undefined) }));

if (!TEST_DATABASE_URL) console.warn("[project-availability-poll.integration] TEST_DATABASE_URL absente — suite SKIPPÉE.");

describe.skipIf(!TEST_DATABASE_URL)("sondage de dispo sur la fiche projet (intégration Postgres)", () => {
  let db: import("@prisma/client").PrismaClient;
  let projects: typeof import("./projects");
  let pollLib: typeof import("./project-availability-poll");
  let communityId: string;
  let counter = 0;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as import("@prisma/client").PrismaClient;
    projects = await import("./projects");
    pollLib = await import("./project-availability-poll");
  });
  afterAll(async () => { await db.$disconnect(); });
  beforeEach(async () => {
    vi.stubEnv("PROJECT_ORGANIZER_ENABLED", "true");
    await db.$executeRawUnsafe(`TRUNCATE "SessionAvailabilityPoll", "ProjectEntry", "Project", "User", "Community" CASCADE`);
    communityId = (await db.community.create({ data: { slug: "default", name: "Défaut", status: "ACTIVE" }, select: { id: true } })).id;
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  async function makeUser(inCommunity = communityId) {
    const id = `user-${++counter}`;
    const user = await db.user.create({ data: { discordId: id, discordName: id } });
    await db.membership.create({ data: { communityId: inCommunity, userId: user.id, status: "ACTIVE" } });
    return user;
  }
  async function makeProject(organizerId: string) {
    const result = await projects.createProject(organizerId, communityId, { name: "Expédition Valheim", description: "Finir la campagne ensemble" }, new Date(Date.now() + 10 * 86_400_000), new Date());
    if (!result.ok) throw new Error(result.reason);
    return result.projectId;
  }
  async function makePoll(creatorId: string, opts: { status?: "OPEN" | "CLOSED"; projectId?: string | null; community?: string; answers?: string[] } = {}) {
    const poll = await db.sessionAvailabilityPoll.create({
      data: {
        communityId: opts.community ?? communityId, createdById: creatorId, title: "Quel soir ?", status: opts.status ?? "OPEN", projectId: opts.projectId ?? null,
        participants: { create: [creatorId, ...(opts.answers ?? [])].map((userId) => ({ userId })) },
        slots: { create: [
          { start: new Date("2027-01-09T20:00:00Z"), end: new Date("2027-01-09T22:00:00Z") },
          { start: new Date("2027-01-08T20:00:00Z"), end: new Date("2027-01-08T22:00:00Z") },
        ] },
      },
      include: { slots: true },
    });
    for (const userId of opts.answers ?? []) await db.sessionAvailabilityPollResponse.create({ data: { pollId: poll.id, slotId: poll.slots[0].id, userId, answer: "AVAILABLE" } });
    return poll;
  }

  it("aucun sondage : null (état vide)", async () => {
    const organizer = await makeUser();
    const projectId = await makeProject(organizer.id);
    expect(await pollLib.getProjectAvailabilityPoll(organizer.id, communityId, projectId)).toBeNull();
  });

  it("sondage ouvert : statut, créneaux triés en français et nombre de réponses", async () => {
    const organizer = await makeUser();
    const a = await makeUser();
    const b = await makeUser();
    const projectId = await makeProject(organizer.id);
    await makePoll(organizer.id, { projectId, answers: [a.id, b.id] });
    const view = await pollLib.getProjectAvailabilityPoll(a.id, communityId, projectId);
    expect(view?.statusLabel).toBe("Sondage ouvert");
    expect(view?.slots).toHaveLength(2);
    expect(view?.slots[0].label).toMatch(/^vendredi 8 janvier.* 20:00$/);
    expect(view?.slots[1].label).toMatch(/^samedi 9 janvier.* 20:00$/);
    expect(view?.responseLabel).toBe("2 réponses");
  });

  it("sondage clos", async () => {
    const organizer = await makeUser();
    const projectId = await makeProject(organizer.id);
    await makePoll(organizer.id, { projectId, status: "CLOSED" });
    const view = await pollLib.getProjectAvailabilityPoll(organizer.id, communityId, projectId);
    expect(view?.status).toBe("CLOSED");
    expect(view?.statusLabel).toBe("Sondage clos");
    expect(view?.responseLabel).toBe("0 réponse");
  });

  it("isolation : une autre communauté ne voit pas le sondage, ne peut ni rattacher ni détacher", async () => {
    const organizer = await makeUser();
    const projectId = await makeProject(organizer.id);
    const poll = await makePoll(organizer.id, { projectId });
    const other = await db.community.create({ data: { slug: `autre-${++counter}`, name: "Autre", status: "ACTIVE" } });
    const outsider = await makeUser(other.id);
    expect(await pollLib.getProjectAvailabilityPoll(outsider.id, communityId, projectId)).toBeNull();
    expect(await pollLib.attachPollToProject(outsider.id, communityId, projectId, poll.id)).toEqual({ ok: false, reason: "missing" });
    expect(await pollLib.detachPollFromProject(outsider.id, communityId, projectId, poll.id)).toEqual({ ok: false, reason: "missing" });
    expect(await pollLib.listAttachablePolls(outsider.id, other.id)).toEqual([]);
    expect((await db.sessionAvailabilityPoll.findUniqueOrThrow({ where: { id: poll.id } })).projectId).toBe(projectId);
  });

  it("non-membre : refusé par le point d'entrée de la fiche (aucune communauté de projets)", async () => {
    const stranger = await db.user.create({ data: { discordId: `stranger-${++counter}`, discordName: "Intrus" } });
    expect(await projects.getProjectsCommunityId(stranger.id)).toBeNull();
  });

  it("rattacher : seul l'organisateur, seulement son propre sondage non rattaché ; détacher ne supprime pas", async () => {
    const organizer = await makeUser();
    const player = await makeUser();
    const projectId = await makeProject(organizer.id);
    const mine = await makePoll(organizer.id);
    const theirs = await makePoll(player.id);
    expect(await pollLib.attachPollToProject(player.id, communityId, projectId, mine.id)).toEqual({ ok: false, reason: "forbidden" });
    expect(await pollLib.attachPollToProject(organizer.id, communityId, projectId, theirs.id)).toEqual({ ok: false, reason: "poll_missing" });
    expect((await pollLib.listAttachablePolls(organizer.id, communityId)).map((p) => p.id)).toEqual([mine.id]);
    expect(await pollLib.attachPollToProject(organizer.id, communityId, projectId, mine.id)).toEqual({ ok: true });
    expect(await pollLib.attachPollToProject(organizer.id, communityId, projectId, mine.id)).toEqual({ ok: false, reason: "poll_missing" });
    expect((await pollLib.getProjectAvailabilityPoll(player.id, communityId, projectId))?.id).toBe(mine.id);
    expect(await pollLib.detachPollFromProject(organizer.id, communityId, projectId, mine.id)).toEqual({ ok: true });
    expect(await db.sessionAvailabilityPoll.count({ where: { id: mine.id } })).toBe(1);
    expect(await pollLib.getProjectAvailabilityPoll(player.id, communityId, projectId)).toBeNull();
  });

  it("supprimer le projet détache le sondage (SET NULL) sans le supprimer", async () => {
    const organizer = await makeUser();
    const projectId = await makeProject(organizer.id);
    const poll = await makePoll(organizer.id, { projectId });
    await db.project.delete({ where: { id: projectId } });
    expect((await db.sessionAvailabilityPoll.findUniqueOrThrow({ where: { id: poll.id } })).projectId).toBeNull();
  });

  it("flag éteint : rien n'est lu ni écrit", async () => {
    const organizer = await makeUser();
    const projectId = await makeProject(organizer.id);
    const poll = await makePoll(organizer.id, { projectId });
    vi.stubEnv("PROJECT_ORGANIZER_ENABLED", "");
    expect(await pollLib.getProjectAvailabilityPoll(organizer.id, communityId, projectId)).toBeNull();
    expect(await pollLib.detachPollFromProject(organizer.id, communityId, projectId, poll.id)).toEqual({ ok: false, reason: "disabled" });
  });
});
