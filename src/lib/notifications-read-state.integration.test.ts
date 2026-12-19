import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cloche du site : une notification n'est « lue » que sur ACTION explicite (ouverture de la cloche, « Tout marquer comme lu », clic
 * sur une notification du centre). Créer, compter, lister, regrouper (tout ce que fait le rendu serveur de l'en-tête et de la page
 * /notifications) ne marque jamais rien comme lu. PostgreSQL local jetable, jamais Neon.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ user: { id: "viewer" } as { id: string } | null }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (TEST_DATABASE_URL && new URL(TEST_DATABASE_URL).hostname !== "127.0.0.1") throw new Error("Postgres local 127.0.0.1 uniquement");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/current-user", () => ({ getCurrentUser: vi.fn(async () => mocks.user) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((to: string) => { throw new Error(`REDIRECT:${to}`); }) }));

describe.skipIf(!TEST_DATABASE_URL)("cloche : état lu / non lu (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let lib: typeof import("./notifications");
  let actions: typeof import("../app/notifications-actions");
  let centerActions: typeof import("../app/notifications/actions");

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    lib = await import("./notifications");
    actions = await import("../app/notifications-actions");
    centerActions = await import("../app/notifications/actions");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => { vi.unstubAllEnvs(); });
  beforeEach(async () => {
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("NOTIFICATION_CENTER_ENABLED", "true");
    mocks.user = { id: "viewer" };
    await db.$executeRawUnsafe('TRUNCATE "Notification", "Membership", "User", "Community" CASCADE');
    await db.community.create({ data: { id: "community-a", slug: "default", name: "Serveur A", status: "ACTIVE" } });
    await db.user.createMany({ data: [{ id: "viewer", discordId: "1", discordName: "viewer" }, { id: "other", discordId: "2", discordName: "other" }] });
    await db.membership.createMany({ data: ["viewer", "other"].map((userId) => ({ userId, communityId: "community-a", status: "ACTIVE" as const })) });
    for (const userId of ["viewer", "other"]) {
      await lib.createNotification({ communityId: "community-a", userId, type: "SESSION_CREATED", title: "📣 Nouvelle soirée", message: "date", relatedSessionId: "s1" });
    }
  });

  const unread = (userId: string) => db.notification.count({ where: { userId, read: false } });

  it("une notification créée est NON lue ; la première visite (comptage, liste, regroupement du rendu serveur) ne la marque pas lue", async () => {
    expect(await unread("viewer")).toBe(1);
    for (let visit = 0; visit < 3; visit += 1) {
      expect(await lib.getUnreadNotificationCount("viewer")).toBe(1);
      const recent = await lib.listRecentNotifications("viewer", 20);
      expect(recent.map((row) => row.read)).toEqual([false]);
      const grouped = await lib.groupNotifications(recent, "viewer");
      expect(grouped.map((row) => row.read)).toEqual([false]);
    }
    expect(await unread("viewer")).toBe(1);
  });

  it("« Tout marquer comme lu » (ouverture de la cloche) ne marque que les notifications de la personne", async () => {
    await actions.markAllNotificationsReadAction();
    expect(await unread("viewer")).toBe(0);
    expect(await unread("other")).toBe(1);
  });

  it("le clic sur UNE notification du centre ne marque que celle-là, jamais celle d'un autre", async () => {
    await lib.createNotification({ communityId: "community-a", userId: "viewer", type: "SESSION_RESULT", title: "🎮 Soirée validée", message: "date", relatedSessionId: "s2" });
    const [first] = await db.notification.findMany({ where: { userId: "viewer" }, orderBy: { createdAt: "asc" } });
    const otherRow = await db.notification.findFirstOrThrow({ where: { userId: "other" } });
    const form = (id: string) => { const data = new FormData(); data.set("id", id); return data; };
    await centerActions.markNotificationReadAction(form(first.id));
    await centerActions.markNotificationReadAction(form(otherRow.id));
    expect(await db.notification.count({ where: { userId: "viewer", read: true } })).toBe(1);
    expect((await db.notification.findUniqueOrThrow({ where: { id: first.id } })).read).toBe(true);
    expect((await db.notification.findUniqueOrThrow({ where: { id: otherRow.id } })).read).toBe(false);
  });
});
