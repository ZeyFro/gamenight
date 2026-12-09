import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";

/**
 * Visibilité des soirées — tests d'intégration Postgres (CI uniquement, jamais en local : base partagée).
 * Garantie centrale : une soirée PRIVATE, mais aussi PUBLIC ou APPLICATION, n'ouvre AUCUN accès au contenu
 * à un non-invité ; seules les soirées PUBLIC / APPLICATION apparaissent dans la liste « ouvertes »
 * (informations minimales). L'accès ne naît que d'une invitation ACTIVE (jointure ou candidature acceptée).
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
    "[session-visibility.integration.test] TEST_DATABASE_URL absente — suite SKIPPÉE. " +
      "La non-fuite des soirées privées/publiques/sur candidature n'est PAS validée par cette exécution."
  );
}

describe.skipIf(!TEST_DATABASE_URL)("visibilité des soirées (intégration Postgres)", () => {
  let db: import("@prisma/client").PrismaClient;
  let access: typeof import("./session-access");
  let apps: typeof import("./session-applications");
  let seats: typeof import("./session-seats");
  let wall: typeof import("./wallclock");

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as import("@prisma/client").PrismaClient;
    access = await import("./session-access");
    apps = await import("./session-applications");
    seats = await import("./session-seats");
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
  const runId = randomUUID();
  const uniq = (label: string) => `${label}-${runId}-${++counter}`;

  async function defaultCommunityId() {
    const community = await db.community.upsert({
      where: { slug: "default" },
      create: { slug: "default", name: "Défaut", status: "ACTIVE" },
      update: { status: "ACTIVE" },
      select: { id: true },
    });
    return community.id;
  }

  async function makeUser(communityId?: string) {
    const id = uniq("user");
    const user = await db.user.create({ data: { discordId: id, discordName: id } });
    await db.membership.create({ data: { communityId: communityId ?? (await defaultCommunityId()), userId: user.id, status: "ACTIVE" } });
    return user;
  }

  async function makeSession(
    creatorId: string,
    visibility: "PRIVATE" | "PUBLIC" | "APPLICATION",
    extra: Partial<import("@prisma/client").Prisma.SessionUncheckedCreateInput> = {}
  ) {
    return db.session.create({
      data: {
        date: new Date(wall.wallClockNow().getTime() + 2 * 24 * 3_600_000),
        createdById: creatorId,
        status: "VOTING",
        visibility,
        ...extra,
      },
    });
  }

  async function makeScene() {
    const creator = await makeUser();
    const stranger = await makeUser();
    const priv = await makeSession(creator.id, "PRIVATE");
    const pub = await makeSession(creator.id, "PUBLIC");
    const application = await makeSession(creator.id, "APPLICATION");
    return { creator, stranger, priv, pub, application };
  }

  describe("non-fuite", () => {
    it("aucune visibilité n'ouvre l'accès au contenu à un non-invité (liste, détail, id forgé)", async () => {
      const { stranger, priv, pub, application } = await makeScene();
      const rows = await db.session.findMany({ where: await access.accessibleSessionWhereFor(stranger.id), select: { id: true } });
      expect(rows).toEqual([]);
      for (const session of [priv, pub, application]) {
        expect(await access.getSessionAccessRole(stranger.id, session.id)).toBeNull();
        expect(await access.canAccessSession(stranger.id, session.id)).toBe(false);
      }
    });

    it("la liste « ouvertes » ne contient jamais une soirée PRIVATE", async () => {
      const { stranger, pub, application } = await makeScene();
      const ids = (await apps.listDiscoverableSessions(stranger.id)).map((session) => session.id).sort();
      expect(ids).toEqual([pub.id, application.id].sort());
    });

    it("les informations exposées sont minimales (pas d'invités, pas de contenu)", async () => {
      const { stranger } = await makeScene();
      const [first] = await apps.listDiscoverableSessions(stranger.id);
      expect(Object.keys(first).sort()).toEqual([
        "applicationStatus", "attendanceCapacity", "canApply", "canJoin", "confirmedCount", "date", "decidedGameName", "id", "organizerName", "status", "visibility", "waitlistCount",
      ]);
    });

    it("lien direct : PUBLIC et SUR CANDIDATURE consultables par un membre non invité, jamais une PRIVÉE", async () => {
      const { stranger, priv, pub, application } = await makeScene();
      expect(await apps.getDiscoverableSessionPreview(stranger.id, priv.id)).toBeNull();
      expect((await apps.getDiscoverableSessionPreview(stranger.id, pub.id))?.visibility).toBe("PUBLIC");
      expect((await apps.getDiscoverableSessionPreview(stranger.id, application.id))?.visibility).toBe("APPLICATION");
    });

    it("lien direct : un membre d'une autre communauté ne voit rien", async () => {
      const { pub } = await makeScene();
      const other = await db.community.create({ data: { slug: uniq("autre"), name: "Autre", status: "ACTIVE" } });
      const outsider = await makeUser(other.id);
      expect(await apps.getDiscoverableSessionPreview(outsider.id, pub.id)).toBeNull();
    });

    it("lien direct : une soirée terminée reste consultable, commandes fermées", async () => {
      const creator = await makeUser();
      const stranger = await makeUser();
      const done = await makeSession(creator.id, "PUBLIC", { status: "DONE" });
      const preview = await apps.getDiscoverableSessionPreview(stranger.id, done.id);
      expect(preview?.canJoin).toBe(false);
      expect(preview?.canApply).toBe(false);
    });

    it("le créateur et un invité actif ne revoient pas la soirée dans « ouvertes »", async () => {
      const { creator, stranger, pub } = await makeScene();
      expect((await apps.listDiscoverableSessions(creator.id)).map((session) => session.id)).not.toContain(pub.id);
      await apps.joinPublicSession(stranger.id, pub.id);
      expect((await apps.listDiscoverableSessions(stranger.id)).map((session) => session.id)).not.toContain(pub.id);
    });

    it("un membre d'une autre communauté ne voit rien", async () => {
      const { creator } = await makeScene();
      void creator;
      const other = await db.community.create({ data: { slug: uniq("autre"), name: "Autre", status: "ACTIVE" } });
      const outsider = await makeUser(other.id);
      expect(await apps.listDiscoverableSessions(outsider.id)).toEqual([]);
    });

    it("une soirée terminée, annulée ou passée n'est pas listée", async () => {
      const creator = await makeUser();
      const stranger = await makeUser();
      await makeSession(creator.id, "PUBLIC", { status: "DONE" });
      await makeSession(creator.id, "PUBLIC", { status: "CANCELLED" });
      await makeSession(creator.id, "PUBLIC", { date: new Date(wall.wallClockNow().getTime() - 3_600_000) });
      expect(await apps.listDiscoverableSessions(stranger.id)).toEqual([]);
    });

    it("flag éteint : liste vide et jointure refusée, même pour une soirée stockée PUBLIC", async () => {
      vi.stubEnv("SESSION_VISIBILITY_ENABLED", "");
      const { stranger, pub } = await makeScene();
      expect(await apps.listDiscoverableSessions(stranger.id)).toEqual([]);
      expect(await apps.joinPublicSession(stranger.id, pub.id)).toEqual({ ok: false, reason: "disabled" });
      expect(await access.canAccessSession(stranger.id, pub.id)).toBe(false);
    });
  });

  describe("soirée publique", () => {
    it("le service partagé admet un invité privé, refuse un privé inconnu, met un public complet en attente et isole les communautés", async () => {
      const { creator, stranger } = await makeScene();
      const communityB = await db.community.create({ data: { slug: uniq("b"), name: "Communauté B", status: "ACTIVE" } });
      const memberB = await makeUser(communityB.id);
      const privateSession = await makeSession(creator.id, "PRIVATE", { status: "SCHEDULED", attendanceCapacity: 3 });
      await access.inviteToSession(privateSession.id, creator.id, stranger.id);
      const publicSession = await makeSession(creator.id, "PUBLIC", { status: "SCHEDULED", attendanceCapacity: 1 });
      await db.sessionSeat.create({ data: { sessionId: publicSession.id, userId: creator.id, status: "CONFIRMED" } });
      const fullSession = await makeSession(creator.id, "PUBLIC", { status: "SCHEDULED", attendanceCapacity: 1 });
      await db.sessionSeat.create({ data: { sessionId: fullSession.id, userId: creator.id, status: "CONFIRMED" } });

      expect(await apps.requestSessionParticipation(creator.id, privateSession.id)).toEqual({ ok: true, status: "CONFIRMED" });
      expect(await apps.requestSessionParticipation(stranger.id, privateSession.id)).toEqual({ ok: true, status: "CONFIRMED" });
      expect(await apps.requestSessionParticipation(memberB.id, publicSession.id)).toEqual({ ok: false, reason: "not_found" });
      expect(await apps.requestSessionParticipation(stranger.id, fullSession.id)).toEqual({ ok: true, status: "WAITLIST" });
      expect(await db.sessionSeat.findUniqueOrThrow({ where: { sessionId_userId: { sessionId: fullSession.id, userId: stranger.id } } })).toMatchObject({ status: "WAITLIST" });
    });

    it("« Rejoindre » crée une invitation ACTIVE et ouvre l'accès", async () => {
      const { stranger, pub } = await makeScene();
      expect(await apps.joinPublicSession(stranger.id, pub.id)).toMatchObject({ ok: true });
      expect(await access.getSessionAccessRole(stranger.id, pub.id)).toBe("guest");
      const invite = await db.sessionInvite.findUniqueOrThrow({ where: { sessionId_userId: { sessionId: pub.id, userId: stranger.id } } });
      expect(invite.status).toBe("ACTIVE");
    });

    it("refuse PRIVATE et APPLICATION, sans aucune invitation créée", async () => {
      const { stranger, priv, application } = await makeScene();
      expect(await apps.joinPublicSession(stranger.id, priv.id)).toEqual({ ok: false, reason: "not_public" });
      expect(await apps.joinPublicSession(stranger.id, application.id)).toEqual({ ok: false, reason: "not_public" });
      expect(await db.sessionInvite.count()).toBe(0);
    });

    it("refuse un non-membre de la communauté de la soirée", async () => {
      const { pub } = await makeScene();
      const other = await db.community.create({ data: { slug: uniq("autre"), name: "Autre", status: "ACTIVE" } });
      const outsider = await makeUser(other.id);
      expect(await apps.joinPublicSession(outsider.id, pub.id)).toEqual({ ok: false, reason: "not_found" });
      expect(await db.sessionInvite.count()).toBe(0);
    });

    it("un invité retiré par l'organisateur ne revient pas seul", async () => {
      const { creator, stranger, pub } = await makeScene();
      await apps.joinPublicSession(stranger.id, pub.id);
      await access.revokeSessionInvite(pub.id, stranger.id, creator.id);
      expect(await apps.joinPublicSession(stranger.id, pub.id)).toEqual({ ok: false, reason: "removed" });
      expect(await access.canAccessSession(stranger.id, pub.id)).toBe(false);
    });

    it("liste d'attente : au-delà de la capacité, « Rejoindre » place en attente (FIFO)", async () => {
      const creator = await makeUser();
      const first = await makeUser();
      const second = await makeUser();
      const session = await makeSession(creator.id, "PUBLIC", { status: "SCHEDULED", attendanceCapacity: 1 });
      expect(await apps.joinPublicSession(first.id, session.id)).toEqual({ ok: true, seat: "CONFIRMED" });
      expect(await apps.joinPublicSession(second.id, session.id)).toEqual({ ok: true, seat: "WAITLIST" });
    });

    it("deux demandes simultanées partagent la dernière place sans double édition Discord", async () => {
      const creator = await makeUser();
      const first = await makeUser();
      const second = await makeUser();
      const session = await makeSession(creator.id, "PUBLIC", { status: "SCHEDULED", attendanceCapacity: 2, announceViaBot: true });
      await db.sessionSeat.create({ data: { sessionId: session.id, userId: creator.id, status: "CONFIRMED" } });
      const results = await Promise.all([
        apps.joinPublicSession(first.id, session.id),
        apps.joinPublicSession(second.id, session.id),
      ]);
      expect(results.filter(result => result.ok && result.seat === "CONFIRMED")).toHaveLength(1);
      expect(results.filter(result => result.ok && result.seat === "WAITLIST")).toHaveLength(1);
      expect(await db.sessionSeat.count({ where: { sessionId: session.id, status: "CONFIRMED" } })).toBe(2);
      expect(await db.sessionSeat.count({ where: { sessionId: session.id, status: "WAITLIST" } })).toBe(1);
      // L'ajout au fil privé crée aussi un événement SESSION_MODIFIED de rôle
      // invite-sync. La carte annonce, elle, ne doit avoir qu'une édition.
      expect(await db.notificationDelivery.count({ where: { event: { sourceId: session.id, eventType: "SESSION_MODIFIED" }, operation: "EDIT", targetSlot: { contains: ":announce" } } })).toBe(1);
    });

    it("le retrait partagé d'une candidature la retire, et le retrait d'un confirmé promeut le premier de la file", async () => {
      const { creator, stranger, application } = await makeScene();
      expect(await apps.requestSessionParticipation(stranger.id, application.id, "Présent !")).toEqual({ ok: true, status: "PENDING" });
      expect(await apps.withdrawSessionParticipation(stranger.id, application.id)).toEqual({ ok: true, status: "WITHDRAWN" });
      expect(await db.sessionApplication.findUniqueOrThrow({ where: { sessionId_applicantId: { sessionId: application.id, applicantId: stranger.id } } })).toMatchObject({ status: "WITHDRAWN" });

      const confirmed = await makeUser();
      const waiting = await makeUser();
      const full = await makeSession(creator.id, "PUBLIC", { status: "SCHEDULED", attendanceCapacity: 2 });
      await db.sessionSeat.create({ data: { sessionId: full.id, userId: creator.id, status: "CONFIRMED" } });
      await expect(apps.requestSessionParticipation(confirmed.id, full.id)).resolves.toMatchObject({ ok: true, status: "CONFIRMED" });
      await expect(apps.requestSessionParticipation(waiting.id, full.id)).resolves.toMatchObject({ ok: true, status: "WAITLIST" });
      expect(await apps.withdrawSessionParticipation(confirmed.id, full.id)).toEqual({ ok: true, status: "LEFT" });
      expect(await db.sessionSeat.findUniqueOrThrow({ where: { sessionId_userId: { sessionId: full.id, userId: waiting.id } } })).toMatchObject({ status: "CONFIRMED" });
      expect(await access.canAccessSession(confirmed.id, full.id)).toBe(false);
    });
  });

  describe("soirée sur candidature", () => {
    it("une candidature n'ouvre aucun accès avant acceptation", async () => {
      const { stranger, application } = await makeScene();
      expect(await apps.applyToSession(stranger.id, application.id, "Je peux venir !")).toEqual({ ok: true });
      expect(await access.canAccessSession(stranger.id, application.id)).toBe(false);
      expect((await apps.listDiscoverableSessions(stranger.id)).find((session) => session.id === application.id)?.applicationStatus).toBe("PENDING");
    });

    it("refuse la candidature sur PUBLIC et PRIVATE", async () => {
      const { stranger, pub, priv } = await makeScene();
      expect(await apps.applyToSession(stranger.id, pub.id, "")).toEqual({ ok: false, reason: "not_application" });
      expect(await apps.applyToSession(stranger.id, priv.id, "")).toEqual({ ok: false, reason: "not_application" });
      expect(await db.sessionApplication.count()).toBe(0);
    });

    it("le créateur accepte : invitation ACTIVE, accès ouvert", async () => {
      const { creator, stranger, application } = await makeScene();
      await apps.applyToSession(stranger.id, application.id, "");
      const row = await db.sessionApplication.findFirstOrThrow({ where: { sessionId: application.id } });
      expect(await apps.decideSessionApplication(creator.id, row.id, "ACCEPT")).toEqual({ ok: true });
      expect(await access.getSessionAccessRole(stranger.id, application.id)).toBe("guest");
      expect((await db.sessionApplication.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("ACCEPTED");
    });

    it("acceptation : un MP personnel (SESSION_DM) est enfilé pour le candidat, une seule fois ; le refus n'en enfile aucun", async () => {
      vi.stubEnv("DISCORD_DM_SESSION_ENABLED", "true");
      const { creator, stranger, application } = await makeScene();
      const refused = await makeUser();
      await apps.applyToSession(stranger.id, application.id, "");
      await apps.applyToSession(refused.id, application.id, "");
      const accepted = await db.sessionApplication.findUniqueOrThrow({ where: { sessionId_applicantId: { sessionId: application.id, applicantId: stranger.id } } });
      const declined = await db.sessionApplication.findUniqueOrThrow({ where: { sessionId_applicantId: { sessionId: application.id, applicantId: refused.id } } });

      expect(await apps.decideSessionApplication(creator.id, accepted.id, "ACCEPT")).toEqual({ ok: true });
      expect(await apps.decideSessionApplication(creator.id, declined.id, "DECLINE")).toEqual({ ok: true });
      // Rejouer la décision ne crée rien de plus (déjà non PENDING).
      expect(await apps.decideSessionApplication(creator.id, accepted.id, "ACCEPT")).toEqual({ ok: false, reason: "not_pending" });

      const dms = await db.notificationDelivery.findMany({
        where: { channel: "DISCORD_DM", recipientKey: { in: [`user:${stranger.id}`, `user:${refused.id}`] }, targetSlot: { contains: `:SESSION:${application.id}:dm:accepted:` } },
        include: { event: true },
      });
      expect(dms).toHaveLength(1);
      expect(dms[0]).toMatchObject({ recipientKey: `user:${stranger.id}`, transport: "BOT", operation: "SEND" });
      expect(dms[0].event).toMatchObject({ eventType: "SESSION_DM", sourceId: application.id });
    });

    it("acceptation : aucun MP enfilé quand les MP de soirée sont éteints", async () => {
      vi.stubEnv("DISCORD_DM_SESSION_ENABLED", "");
      const { creator, stranger, application } = await makeScene();
      await apps.applyToSession(stranger.id, application.id, "");
      const row = await db.sessionApplication.findFirstOrThrow({ where: { sessionId: application.id } });
      await apps.decideSessionApplication(creator.id, row.id, "ACCEPT");
      expect(await db.notificationDelivery.count({ where: { recipientKey: `user:${stranger.id}`, channel: "DISCORD_DM" } })).toBe(0);
    });

    it("une candidature acceptée quand la capacité est atteinte rejoint la liste d'attente", async () => {
      const { creator, stranger } = await makeScene();
      const session = await makeSession(creator.id, "APPLICATION", { status: "SCHEDULED", attendanceCapacity: 1 });
      const confirmed = await makeUser();
      await access.inviteToSession(session.id, creator.id, confirmed.id);
      expect(await seats.changeSessionSeat(confirmed.id, session.id, { kind: "join" })).toMatchObject({ ok: true, status: "CONFIRMED" });

      expect(await apps.applyToSession(stranger.id, session.id, "Je peux venir !")).toEqual({ ok: true });
      const application = await db.sessionApplication.findUniqueOrThrow({ where: { sessionId_applicantId: { sessionId: session.id, applicantId: stranger.id } } });
      expect(await apps.decideSessionApplication(creator.id, application.id, "ACCEPT")).toEqual({ ok: true });
      expect(await db.sessionSeat.findUniqueOrThrow({ where: { sessionId_userId: { sessionId: session.id, userId: stranger.id } } })).toMatchObject({ status: "WAITLIST" });
    });

    it("un refus n'ouvre aucun accès et autorise une seule nouvelle candidature", async () => {
      const { creator, stranger, application } = await makeScene();
      await apps.applyToSession(stranger.id, application.id, "Je peux venir !");
      const row = await db.sessionApplication.findFirstOrThrow({ where: { sessionId: application.id } });
      expect(await apps.decideSessionApplication(creator.id, row.id, "DECLINE")).toEqual({ ok: true });
      expect(await access.canAccessSession(stranger.id, application.id)).toBe(false);
      expect((await db.sessionApplication.findUniqueOrThrow({ where: { id: row.id } })).refusalCount).toBe(1);
      expect((await apps.listDiscoverableSessions(stranger.id)).find((session) => session.id === application.id)?.canApply).toBe(true);

      // Une seule nouvelle candidature après le premier refus.
      expect(await apps.applyToSession(stranger.id, application.id, "Je retente ma chance")).toEqual({ ok: true });
      expect(await apps.decideSessionApplication(creator.id, row.id, "DECLINE")).toEqual({ ok: true });
      expect(await access.canAccessSession(stranger.id, application.id)).toBe(false);
      expect((await db.sessionApplication.findUniqueOrThrow({ where: { id: row.id } })).refusalCount).toBe(2);
      expect((await apps.listDiscoverableSessions(stranger.id)).find((session) => session.id === application.id)?.canApply).toBe(false);
      expect(await apps.applyToSession(stranger.id, application.id, "Encore une ?")).toEqual({ ok: false, reason: "declined" });
      expect((await db.sessionApplication.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("DECLINED");
    });

    it("ni le candidat ni un tiers ne peuvent décider ; une décision n'est prise qu'une fois", async () => {
      const { creator, stranger, application } = await makeScene();
      const third = await makeUser();
      await apps.applyToSession(stranger.id, application.id, "");
      const row = await db.sessionApplication.findFirstOrThrow({ where: { sessionId: application.id } });
      expect(await apps.decideSessionApplication(stranger.id, row.id, "ACCEPT")).toEqual({ ok: false, reason: "forbidden" });
      expect(await apps.decideSessionApplication(third.id, row.id, "ACCEPT")).toEqual({ ok: false, reason: "forbidden" });
      expect(await access.canAccessSession(stranger.id, application.id)).toBe(false);
      expect(await apps.decideSessionApplication(creator.id, row.id, "ACCEPT")).toEqual({ ok: true });
      expect(await apps.decideSessionApplication(creator.id, row.id, "DECLINE")).toEqual({ ok: false, reason: "not_pending" });
    });

    it("le candidat peut retirer sa candidature en attente", async () => {
      const { stranger, application } = await makeScene();
      await apps.applyToSession(stranger.id, application.id, "");
      expect(await apps.withdrawApplication(stranger.id, application.id)).toBe(true);
      expect(await apps.withdrawApplication(stranger.id, application.id)).toBe(false);
    });
  });

  describe("coorganisateur", () => {
    it("n'est désigné que par le créateur, parmi les invités actifs", async () => {
      const { creator, stranger, pub } = await makeScene();
      const invited = await makeUser();
      expect(await apps.setSessionCoOrganizer(creator.id, pub.id, invited.id)).toEqual({ ok: false, reason: "invalid" });
      await apps.joinPublicSession(invited.id, pub.id);
      expect(await apps.setSessionCoOrganizer(stranger.id, pub.id, invited.id)).toEqual({ ok: false, reason: "not_found" });
      expect(await apps.setSessionCoOrganizer(invited.id, pub.id, invited.id)).toEqual({ ok: false, reason: "forbidden" });
      expect(await apps.setSessionCoOrganizer(creator.id, pub.id, invited.id)).toEqual({ ok: true });
      expect((await db.session.findUniqueOrThrow({ where: { id: pub.id } })).coOrganizerId).toBe(invited.id);
    });

    it("le coorganisateur accepte une candidature ; un invité simple ne le peut pas", async () => {
      const { creator, stranger, application } = await makeScene();
      const co = await makeUser();
      const plainGuest = await makeUser();
      await access.inviteToSession(application.id, creator.id, co.id);
      await access.inviteToSession(application.id, creator.id, plainGuest.id);
      await apps.setSessionVisibility(creator.id, application.id, "APPLICATION");
      expect(await apps.setSessionCoOrganizer(creator.id, application.id, co.id)).toEqual({ ok: true });
      await apps.applyToSession(stranger.id, application.id, "");
      const row = await db.sessionApplication.findFirstOrThrow({ where: { sessionId: application.id } });
      expect(await apps.decideSessionApplication(plainGuest.id, row.id, "ACCEPT")).toEqual({ ok: false, reason: "forbidden" });
      expect(await apps.decideSessionApplication(co.id, row.id, "ACCEPT")).toEqual({ ok: true });
      expect(await access.canAccessSession(stranger.id, application.id)).toBe(true);
    });

    it("flag éteint : le coorganisateur perd tout pouvoir", async () => {
      const { creator, application } = await makeScene();
      const co = await makeUser();
      await access.inviteToSession(application.id, creator.id, co.id);
      await db.session.update({ where: { id: application.id }, data: { coOrganizerId: co.id } });
      vi.stubEnv("SESSION_VISIBILITY_ENABLED", "");
      const { canManageSession } = await import("./session-visibility");
      expect(canManageSession(co.id, { createdById: creator.id, coOrganizerId: co.id })).toBe(false);
    });
  });

  describe("changement de visibilité", () => {
    it("seul le créateur change la visibilité, et jamais celle d'une soirée terminée", async () => {
      const { creator, stranger, priv } = await makeScene();
      expect(await apps.setSessionVisibility(stranger.id, priv.id, "PUBLIC")).toEqual({ ok: false, reason: "not_found" });
      expect(await apps.setSessionVisibility(creator.id, priv.id, "PUBLIC")).toEqual({ ok: true });
      expect((await apps.listDiscoverableSessions(stranger.id)).map((session) => session.id)).toContain(priv.id);
      expect(await apps.setSessionVisibility(creator.id, priv.id, "PRIVATE")).toEqual({ ok: true });
      expect((await apps.listDiscoverableSessions(stranger.id)).map((session) => session.id)).not.toContain(priv.id);
      await db.session.update({ where: { id: priv.id }, data: { status: "DONE" } });
      expect(await apps.setSessionVisibility(creator.id, priv.id, "PUBLIC")).toEqual({ ok: false, reason: "invalid" });
    });

    it("une valeur inconnue retombe sur PRIVATE", async () => {
      const { creator, pub } = await makeScene();
      expect(await apps.setSessionVisibility(creator.id, pub.id, "n'importe quoi")).toEqual({ ok: true });
      expect((await db.session.findUniqueOrThrow({ where: { id: pub.id } })).visibility).toBe("PRIVATE");
    });
  });
});
