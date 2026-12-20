import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Réglage de confidentialité Steam unique : la désactivation efface la présence « en jeu » stockée. Postgres isolé (TEST_DATABASE_URL). */
const url = process.env.TEST_DATABASE_URL;
const userId = "steam-toggle-user";
const { currentUser } = vi.hoisted(() => ({ currentUser: { value: null as unknown } }));

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => currentUser.value }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@vercel/blob", async (importOriginal) => ({ ...(await importOriginal<typeof import("@vercel/blob")>()), put: vi.fn() }));
if (!url) console.warn("[steam-privacy-toggle] Postgres absent : intégration ignorée.");

describe.skipIf(!url)("toggleSteamPlayXp (réglage Steam unique)", () => {
  let db: import("@prisma/client").PrismaClient;
  let actions: typeof import("./actions");

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    actions = await import("./actions");
  });
  afterAll(async () => {
    if (db) { await db.user.deleteMany({ where: { id: userId } }); await db.$disconnect(); }
  });
  beforeEach(async () => {
    await db.user.deleteMany({ where: { id: userId } });
  });

  async function seed(data: { steamPlayXpEnabled: boolean; steamPublic: boolean }) {
    const user = await db.user.create({
      data: { id: userId, discordId: userId, discordName: userId, steamId64: "76561198000000777", ...data,
        steamNowPlaying: "Secret Game", steamNowPlayingSeenAt: new Date() },
    });
    currentUser.value = user;
  }

  it("désactiver efface « en jeu maintenant » et coupe le partage", async () => {
    await seed({ steamPlayXpEnabled: true, steamPublic: true });
    await actions.toggleSteamPlayXp();
    expect(await db.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({
      steamPlayXpEnabled: false, steamNowPlaying: null, steamNowPlayingSeenAt: null,
    });
  });

  it("activer ne touche pas à la présence stockée et exige un profil public", async () => {
    await seed({ steamPlayXpEnabled: false, steamPublic: false });
    await actions.toggleSteamPlayXp();
    expect((await db.user.findUniqueOrThrow({ where: { id: userId } })).steamPlayXpEnabled).toBe(false);
    await db.user.update({ where: { id: userId }, data: { steamPublic: true } });
    currentUser.value = await db.user.findUniqueOrThrow({ where: { id: userId } });
    await actions.toggleSteamPlayXp();
    expect(await db.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({ steamPlayXpEnabled: true, steamNowPlaying: "Secret Game" });
  });
});
