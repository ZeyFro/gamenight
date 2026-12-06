import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { wallClockNow } from "@/lib/wallclock";

/**
 * Cloche du site : une soirée annulée ajoute « ❌ Soirée annulée » aux personnes qui avaient « Nouvelle soirée » (invités ACTIFS,
 * bonne communauté), sans doublon, sans toucher une autre soirée ni écrire de MP Discord. PostgreSQL local jetable, jamais Neon.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (TEST_DATABASE_URL && new URL(TEST_DATABASE_URL).hostname !== "127.0.0.1") throw new Error("Postgres local 127.0.0.1 uniquement");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

describe.skipIf(!TEST_DATABASE_URL)("cloche : soirée annulée (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let sessions: typeof import("./sessions");
  const future = () => new Date(wallClockNow().getTime() + 24 * 60 * 60 * 1000);

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    sessions = await import("./sessions");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  beforeEach(async () => {
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("SESSION_SERIES_CANCEL_ENABLED", "true");
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "false");
    vi.stubEnv("DISCORD_THREAD_CLOSE_ON_END_ENABLED", "false");
    vi.stubEnv("DISCORD_THREAD_CLEANUP_ENABLED", "false");
    vi.stubEnv("DISCORD_THREAD_CLEANUP_MODE", "dry-run");
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Réseau Discord interdit dans ce test"); }));
    await db.$executeRawUnsafe('TRUNCATE "Notification", "NotificationDelivery", "NotificationEvent", "SessionInvite", "Session", "Membership", "User", "Community" CASCADE');
    await db.community.createMany({ data: [
      { id: "community-a", slug: "default", name: "Serveur A", status: "ACTIVE" },
      { id: "community-b", slug: "other", name: "Serveur B", status: "ACTIVE" },
    ] });
    await db.user.createMany({ data: ["owner", "guest", "revoked", "outsider"].map((id, index) => ({ id, discordId: String(index + 1), discordName: id })) });
    await db.membership.createMany({ data: ["owner", "guest", "revoked"].map((userId) => ({ userId, communityId: "community-a", status: "ACTIVE" as const })) });
    await db.membership.create({ data: { userId: "outsider", communityId: "community-b", status: "ACTIVE" } });
    for (const id of ["s1", "s2"]) {
      await db.session.create({ data: { id, communityId: "community-a", createdById: "owner", date: future(), status: "VOTING", recurrenceGroupId: id === "s1" ? "serie" : null } });
      await db.sessionInvite.createMany({ data: [
        { sessionId: id, userId: "guest", invitedById: "owner", status: "ACTIVE" },
        { sessionId: id, userId: "revoked", invitedById: "owner", status: "REVOKED" },
      ] });
      // « Nouvelle soirée » déjà reçue (le « revoked » l'avait reçue avant son retrait ; « outsider » est d'une autre communauté).
      await db.notification.createMany({ data: ["guest", "revoked"].map((userId) => ({
        userId, communityId: "community-a", type: "SESSION_CREATED" as const, title: "📣 Nouvelle soirée", message: "date", relatedSessionId: id,
      })) });
    }
    await db.notification.create({ data: { userId: "outsider", communityId: "community-b", type: "SESSION_CREATED", title: "📣 Nouvelle soirée", message: "date", relatedSessionId: "s1" } });
  });

  const titles = async (userId: string, sessionId: string) =>
    (await db.notification.findMany({ where: { userId, relatedSessionId: sessionId }, orderBy: { createdAt: "asc" }, select: { title: true, read: true } }));

  it("annulation manuelle : l'invité ACTIF voit « Soirée annulée » (non lue), pas le retiré ni l'autre communauté ; l'autre soirée est intacte", async () => {
    expect(await titles("guest", "s1")).toEqual([{ title: "📣 Nouvelle soirée", read: false }]);
    await sessions.cancelSession("s1");
    expect(await titles("guest", "s1")).toEqual([{ title: "📣 Nouvelle soirée", read: false }, { title: "❌ Soirée annulée", read: false }]);
    expect(await titles("revoked", "s1")).toHaveLength(1);
    expect(await titles("outsider", "s1")).toHaveLength(1);
    expect(await titles("guest", "s2")).toHaveLength(1);
    expect(await titles("owner", "s1")).toHaveLength(0);
    expect(await db.notificationDelivery.count()).toBe(0);
  });

  it("double annulation : aucun doublon", async () => {
    await sessions.cancelSession("s1");
    await sessions.cancelSession("s1");
    expect(await db.notification.count({ where: { userId: "guest", relatedSessionId: "s1", title: "❌ Soirée annulée" } })).toBe(1);
  });

  it("annulation d'une série récurrente : chaque occurrence annulée prévient son invité, une seule fois", async () => {
    expect(await sessions.cancelRecurringSessions("s1", "owner")).toEqual(["s1"]);
    expect(await sessions.cancelRecurringSessions("s1", "owner")).toEqual([]);
    expect(await db.notification.count({ where: { userId: "guest", relatedSessionId: "s1", title: "❌ Soirée annulée" } })).toBe(1);
    expect(await titles("guest", "s2")).toHaveLength(1);
  });

  it("préférence « soirées » coupée : pas de notification d'annulation", async () => {
    await db.userNotificationPreference.create({ data: { userId: "guest", category: "SESSION", enabled: false } });
    await sessions.cancelSession("s1");
    expect(await titles("guest", "s1")).toHaveLength(1);
  });

  it("rappeler la notification directement ne crée aucun doublon (idempotence)", async () => {
    const { notifySessionCancelledInApp } = await import("./session-cancel-notifications");
    await sessions.cancelSession("s1");
    const facts = await db.session.findUniqueOrThrow({ where: { id: "s1" }, select: { id: true, date: true, communityId: true, createdById: true, createdViaRoulette: true } });
    expect(await notifySessionCancelledInApp(facts)).toBe(0);
    expect(await db.notification.count({ where: { relatedSessionId: "s1", title: "❌ Soirée annulée" } })).toBe(1);
  });
});
