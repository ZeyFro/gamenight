import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return {
    prisma: TEST_DATABASE_URL
      ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL })
      : ({} as unknown),
  };
});

if (!TEST_DATABASE_URL) {
  console.warn(
    "[notification-preferences.integration.test] TEST_DATABASE_URL absente — " +
      "tests de persistance PostgreSQL isolée SKIPPÉS."
  );
}

describe.skipIf(!TEST_DATABASE_URL)("notification-preferences (PostgreSQL isolé)", () => {
  let db: import("@prisma/client").PrismaClient;
  let preferences: typeof import("./notification-preferences");

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as import("@prisma/client").PrismaClient;
    preferences = await import("./notification-preferences");
  });

  afterAll(async () => db.$disconnect());

  beforeEach(async () => {
    await db.userNotificationPreference.deleteMany();
    await db.user.deleteMany({ where: { discordId: { startsWith: "notification-pref-test-" } } });
  });

  async function createUser(suffix: string, silenceReminders = false) {
    return db.user.create({
      data: {
        discordId: `notification-pref-test-${suffix}`,
        discordName: suffix,
        silenceReminders,
      },
    });
  }

  it("applique le repli legacy en absence de ligne puis persiste chaque catégorie", async () => {
    const user = await createUser("persistence", true);
    expect(preferences.isPersonalNotificationEnabled(user, "SESSION")).toBe(false);
    expect(preferences.isPersonalNotificationEnabled(user, "ROULETTE")).toBe(false);

    await preferences.setOwnNotificationPreference(user.id, "SESSION", true);
    await preferences.setOwnNotificationPreference(user.id, "ROULETTE", false);

    const stored = await db.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { notificationPreferences: true },
    });
    expect(stored.silenceReminders).toBe(false);
    expect(preferences.isPersonalNotificationEnabled(stored, "SESSION")).toBe(true);
    expect(preferences.isPersonalNotificationEnabled(stored, "ROULETTE")).toBe(false);
  });

  it("la clé composée interdit deux réglages concurrents pour une catégorie", async () => {
    const user = await createUser("unique");
    await preferences.setOwnNotificationPreference(user.id, "SESSION", false);
    await preferences.setOwnNotificationPreference(user.id, "SESSION", true);
    expect(await db.userNotificationPreference.count({ where: { userId: user.id, category: "SESSION" } })).toBe(1);
  });

  it("modifier SESSION et son champ legacy ne réécrit pas la préférence ROULETTE", async () => {
    const user = await createUser("independent");
    await preferences.setOwnNotificationPreference(user.id, "ROULETTE", true);
    await preferences.setOwnNotificationPreference(user.id, "SESSION", false);

    const stored = await db.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { notificationPreferences: true },
    });
    expect(stored.silenceReminders).toBe(true);
    expect(preferences.isPersonalNotificationEnabled(stored, "SESSION")).toBe(false);
    expect(preferences.isPersonalNotificationEnabled(stored, "ROULETTE")).toBe(true);
  });

  it("couper les notifications de SOIRÉE ne coupe ni les roulettes, ni les tournois, ni « Jouer maintenant » (chaque famille garde sa portée)", async () => {
    const user = await createUser("scope");
    await preferences.setOwnNotificationPreference(user.id, "SESSION", false);

    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id }, include: { notificationPreferences: true } });
    expect(preferences.isPersonalNotificationEnabled(stored, "SESSION")).toBe(false);
    for (const family of ["ROULETTE", "TOURNAMENT", "INSTANT_SESSION", "REWARD"] as const) {
      expect(preferences.isPersonalNotificationEnabled(stored, family), family).toBe(true);
      expect(await preferences.filterUsersByNotificationPreference([stored], family), family).toHaveLength(1);
    }
    expect(await preferences.filterUsersByNotificationPreference([stored], "SESSION")).toHaveLength(0);
  });

  it("couper une autre famille ne coupe pas les soirées, et chaque famille se coupe seule", async () => {
    for (const family of ["ROULETTE", "TOURNAMENT", "INSTANT_SESSION"] as const) {
      const user = await createUser("solo-" + family);
      await preferences.setOwnNotificationPreference(user.id, family, false);
      const stored = await db.user.findUniqueOrThrow({ where: { id: user.id }, include: { notificationPreferences: true } });
      expect(stored.silenceReminders).toBe(false);
      expect(preferences.isPersonalNotificationEnabled(stored, family)).toBe(false);
      for (const other of ["SESSION", "ROULETTE", "TOURNAMENT", "INSTANT_SESSION"] as const) {
        if (other !== family) expect(preferences.isPersonalNotificationEnabled(stored, other), family + "/" + other).toBe(true);
      }
    }
  });

  it("une préférence d'une famille déjà posée n'est pas écrasée quand on coupe les soirées ; rallumer les soirées ne rallume pas une famille coupée", async () => {
    const user = await createUser("keep");
    await preferences.setOwnNotificationPreference(user.id, "TOURNAMENT", false);
    await preferences.setOwnNotificationPreference(user.id, "SESSION", false);
    await preferences.setOwnNotificationPreference(user.id, "SESSION", true);
    const stored = await db.user.findUniqueOrThrow({ where: { id: user.id }, include: { notificationPreferences: true } });
    expect(preferences.isPersonalNotificationEnabled(stored, "TOURNAMENT")).toBe(false);
    expect(preferences.isPersonalNotificationEnabled(stored, "SESSION")).toBe(true);
    expect(preferences.isPersonalNotificationEnabled(stored, "ROULETTE")).toBe(true);
    expect(preferences.isPersonalNotificationEnabled(stored, "INSTANT_SESSION")).toBe(true);
  });
});
