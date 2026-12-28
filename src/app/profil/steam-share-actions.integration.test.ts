import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** R06 : partage Steam actif par défaut, information et refus. Postgres isolé (TEST_DATABASE_URL), aucun appel Steam réel. */
const url = process.env.TEST_DATABASE_URL;
const userId = "steam-share-user";
const { currentUser } = vi.hoisted(() => ({ currentUser: { value: null as unknown } }));

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => currentUser.value }));
vi.mock("@/lib/default-community", () => ({ getDefaultCommunityId: async () => "steam-share-community" }));
vi.mock("@/lib/rate-limit", async (original) => ({ ...(await original<typeof import("@/lib/rate-limit")>()), checkRateLimit: () => true }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
if (!url) console.warn("[steam-share-actions] Postgres absent : intégration ignorée.");

describe.skipIf(!url)("partage Steam actif par défaut (actions)", () => {
  let db: import("@prisma/client").PrismaClient;
  let actions: typeof import("./steam-share-actions");

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    actions = await import("./steam-share-actions");
  });
  afterAll(async () => {
    if (db) { await db.user.deleteMany({ where: { id: userId } }); await db.$disconnect(); }
  });
  beforeEach(async () => {
    await db.user.deleteMany({ where: { id: userId } });
    vi.clearAllMocks();
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "true");
    vi.stubEnv("STEAM_API_KEY", "factice");
    vi.stubEnv("STEAM_PLAY_XP_ENABLED", "true");
  });
  afterEach(() => vi.unstubAllEnvs());

  const row = () => db.user.findUniqueOrThrow({ where: { id: userId } });
  const refresh = async () => { currentUser.value = await row(); };
  async function seed(data: { steamId64?: string | null; steamPublic?: boolean; steamPlayXpEnabled?: boolean } = {}) {
    currentUser.value = await db.user.create({
      data: { id: userId, discordId: userId, discordName: userId, steamId64: "76561198000000888", steamPublic: true, ...data },
    });
  }

  async function withCommunity(run: (communityId: string) => Promise<void>) {
    const community = await db.community.create({ data: { name: "The Tower", slug: "steam-share-tower", discordGuildId: "g-steam-share", status: "ACTIVE" } });
    await db.membership.create({ data: { userId, communityId: community.id, status: "ACTIVE" } });
    try { await run(community.id); } finally { await db.community.delete({ where: { id: community.id } }); }
  }

  it("compte déjà lié : rien ne s'active en lisant l'information, seulement une fois affichée", async () => {
    await seed();
    expect(await actions.getSteamShareNotice()).toMatchObject({ xp: false, isPublic: true, privacyUrl: "https://steamcommunity.com/profiles/76561198000000888/edit/settings" });
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamShareInfoShownAt: null });
    expect(await actions.confirmSteamShareNotice()).toBe(true);
    expect(await row()).toMatchObject({ steamPlayXpEnabled: true, steamShareRefusedAt: null, steamShareInfoShownAt: expect.any(Date) });
    await refresh();
    expect(await actions.getSteamShareNotice()).toBeNull();
    expect(await actions.confirmSteamShareNotice()).toBe(false);
  });

  it("XP annoncée à un membre ; l'ancienne question déjà vue ne dispense pas de l'information", async () => {
    await seed();
    await db.user.update({ where: { id: userId }, data: { steamSharePromptShownAt: new Date() } });
    await refresh();
    await withCommunity(async () => { expect(await actions.getSteamShareNotice()).toMatchObject({ xp: true }); });
  });

  it("refus : enregistré, et un affichage en retard ne réactive rien", async () => {
    await seed();
    const stale = currentUser.value;
    expect(await actions.refuseSteamShare()).toBe(true);
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamShareRefusedAt: expect.any(Date) });
    currentUser.value = stale;
    expect(await actions.confirmSteamShareNotice()).toBe(false);
    expect(await actions.getSteamShareNotice()).toBeNull();
    expect((await row()).steamPlayXpEnabled).toBe(false);
  });

  it("« Ne pas partager » après l'affichage coupe, même interrupteur éteint", async () => {
    await seed();
    await actions.confirmSteamShareNotice();
    await db.user.update({ where: { id: userId }, data: { steamNowPlaying: "Jeu", steamNowPlayingSeenAt: new Date() } });
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "false");
    expect(await actions.refuseSteamShare()).toBe(true);
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamNowPlaying: null, steamShareRefusedAt: expect.any(Date) });
  });

  it("coupure dans le profil : enregistrée même interrupteur éteint", async () => {
    const { toggleSteamPlayXp } = await import("./actions");
    await seed({ steamPlayXpEnabled: true, steamPublic: false });
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "false");
    await toggleSteamPlayXp();
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamShareRefusedAt: expect.any(Date) });
  });

  it("ancienne coupure non enregistrée mais avec de l'XP Steam : jamais réactivée", async () => {
    await seed();
    await withCommunity(async (communityId) => {
      await db.xpEvent.create({ data: { communityId, userId, reason: "STEAM_PLAY", sourceId: "2026-12-21:h1", amount: 20, createdAt: new Date("2026-12-21T12:00:00Z") } });
      expect(await actions.getSteamShareNotice()).toBeNull();
      expect(await actions.confirmSteamShareNotice()).toBe(false);
      expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamShareInfoShownAt: null });
    });
  });

  it("ancienne coupure reconnue à son relevé Steam", async () => {
    await seed();
    await withCommunity(async (communityId) => {
      await db.steamPlayDay.create({ data: { communityId, userId, dayKey: "2026-12-21", lastSampleAt: new Date("2026-12-21T12:00:00Z") } });
      expect(await actions.confirmSteamShareNotice()).toBe(false);
    });
  });

  it("le jeu lu sur Discord (R12) n'est pas une coupure Steam", async () => {
    await seed();
    await withCommunity(async (communityId) => {
      await db.steamPlayDay.create({ data: { communityId, userId, dayKey: "2027-01-10", discordSpans: [[0, 60]] } });
      await db.xpEvent.create({ data: { communityId, userId, reason: "STEAM_PLAY", sourceId: "2027-01-10:h1", amount: 20, createdAt: new Date("2027-01-10T12:00:00Z") } });
      expect(await actions.confirmSteamShareNotice()).toBe(true);
    });
  });

  it("nouvelle liaison : activé pour un compte neuf, jamais après un refus", async () => {
    const { STEAM_SHARE_NEVER_CUT_WHERE } = await import("@/lib/steam-share-prompt");
    const link = () => db.user.updateMany({ where: { id: userId, ...STEAM_SHARE_NEVER_CUT_WHERE }, data: { steamPlayXpEnabled: true } });
    await seed();
    expect((await link()).count).toBe(1);
    await actions.refuseSteamShare();
    expect((await link()).count).toBe(0);
    expect((await row()).steamPlayXpEnabled).toBe(false);
  });

  it("interrupteur éteint, compte non lié ou déconnecté : rien n'est activé", async () => {
    await seed();
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "false");
    expect(await actions.getSteamShareNotice()).toBeNull();
    expect(await actions.confirmSteamShareNotice()).toBe(false);
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "true");
    await db.user.update({ where: { id: userId }, data: { steamId64: null } });
    await refresh();
    expect(await actions.confirmSteamShareNotice()).toBe(false);
    currentUser.value = null;
    expect(await actions.confirmSteamShareNotice()).toBe(false);
    expect(await actions.refuseSteamShare()).toBe(false);
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamShareRefusedAt: null, steamShareInfoShownAt: null });
  });
});
