import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** R06 : mémoire par compte de la fenêtre de partage. Postgres isolé (TEST_DATABASE_URL), aucun appel Steam réel. */
const url = process.env.TEST_DATABASE_URL;
const userId = "steam-share-user";
const { currentUser, importSteamLibrary } = vi.hoisted(() => ({ currentUser: { value: null as unknown }, importSteamLibrary: vi.fn() }));

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => currentUser.value }));
vi.mock("@/lib/default-community", () => ({ getDefaultCommunityId: async () => "steam-share-community" }));
vi.mock("@/lib/steam", async (original) => ({ ...(await original<typeof import("@/lib/steam")>()), importSteamLibrary }));
vi.mock("@/lib/rate-limit", async (original) => ({ ...(await original<typeof import("@/lib/rate-limit")>()), checkRateLimit: () => true }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
if (!url) console.warn("[steam-share-actions] Postgres absent : intégration ignorée.");

describe.skipIf(!url)("fenêtre « Partager mon activité Steam » (actions)", () => {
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

  it("un seul affichage, même avec deux onglets en même temps, et partage allumé à l'ouverture", async () => {
    await seed();
    const offers = await Promise.all([actions.claimSteamSharePrompt(), actions.claimSteamSharePrompt()]);
    expect(offers.filter(Boolean)).toHaveLength(1);
    // Membre d'aucune communauté : aucune XP annoncée, même interrupteur allumé.
    expect(offers.find(Boolean)).toMatchObject({ xp: false, isPublic: true, privacyUrl: "https://steamcommunity.com/profiles/76561198000000888/edit/settings" });
    expect(await actions.claimSteamSharePrompt()).toBeNull();
    expect(await row()).toMatchObject({ steamPlayXpEnabled: true, steamShareRefusedAt: null, steamSharePromptShownAt: expect.any(Date) });
  });

  it("XP annoncée à un membre d'une autre communauté que celle par défaut", async () => {
    await seed();
    const community = await db.community.create({ data: { name: "The Tower", slug: "steam-share-tower", discordGuildId: "g-steam-share", status: "ACTIVE" } });
    await db.membership.create({ data: { userId, communityId: community.id, status: "ACTIVE" } });
    try {
      expect(await actions.claimSteamSharePrompt()).toMatchObject({ xp: true });
    } finally {
      await db.community.delete({ where: { id: community.id } });
    }
  });

  it("« Ne pas partager » coupe tout de suite et n'est plus jamais rallumé, même après une nouvelle liaison", async () => {
    await seed();
    await actions.claimSteamSharePrompt();
    await db.user.update({ where: { id: userId }, data: { steamNowPlaying: "Jeu", steamNowPlayingSeenAt: new Date() } });
    await refresh();
    expect(await actions.refuseSteamShare()).toBe(true);
    await db.user.update({ where: { id: userId }, data: { steamSharePromptShownAt: null } });
    await refresh();
    expect(await actions.claimSteamSharePrompt()).toBeNull();
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamNowPlaying: null, steamNowPlayingSeenAt: null, steamShareRefusedAt: expect.any(Date) });
  });

  it("refus dans un autre onglet pendant l'ouverture : la session périmée ne rallume rien", async () => {
    await seed();
    await db.user.update({ where: { id: userId }, data: { steamShareRefusedAt: new Date() } });
    expect(await actions.claimSteamSharePrompt()).toBeNull();
    expect((await row()).steamPlayXpEnabled).toBe(false);
  });

  async function withCommunity(run: (communityId: string) => Promise<void>) {
    const community = await db.community.create({ data: { name: "The Tower", slug: "steam-share-trace", discordGuildId: "g-steam-trace", status: "ACTIVE" } });
    try { await run(community.id); } finally { await db.community.delete({ where: { id: community.id } }); }
  }

  it("ancienne coupure non enregistrée, avec de l'XP Steam ou un relevé : jamais rallumé", async () => {
    await seed();
    await withCommunity(async (communityId) => {
      await db.xpEvent.create({ data: { communityId, userId, reason: "STEAM_PLAY", sourceId: "2026-12-21:h1", amount: 20, createdAt: new Date("2026-12-21T12:00:00Z") } });
      expect(await actions.claimSteamSharePrompt()).toBeNull();
      await db.xpEvent.deleteMany({ where: { communityId, userId } });
      await db.steamPlayDay.create({ data: { communityId, userId, dayKey: "2026-12-21", lastSampleAt: new Date("2026-12-21T12:00:00Z") } });
      expect(await actions.claimSteamSharePrompt()).toBeNull();
      expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamSharePromptShownAt: null });
    });
  });

  it("le jeu lu sur Discord (R12) n'est pas une coupure Steam", async () => {
    await seed();
    await withCommunity(async (communityId) => {
      await db.steamPlayDay.create({ data: { communityId, userId, dayKey: "2027-01-10", discordSpans: [[0, 60]] } });
      await db.xpEvent.create({ data: { communityId, userId, reason: "STEAM_PLAY", sourceId: "2027-01-10:h1", amount: 20, createdAt: new Date("2027-01-10T12:00:00Z") } });
      expect(await actions.claimSteamSharePrompt()).not.toBeNull();
    });
  });

  it("allumé d'office sans visite, puis annoncé une fois ; jamais après un refus, une ancienne coupure ou hors communauté", async () => {
    const { enableSteamShareByDefault } = await import("@/lib/steam-share-prompt");
    await seed();
    expect(await enableSteamShareByDefault()).toBe(0); // membre d'aucune communauté
    await withCommunity(async (communityId) => {
      await db.membership.create({ data: { userId, communityId, status: "ACTIVE" } });
      vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "false");
      expect(await enableSteamShareByDefault()).toBe(0);
      vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "true");
      expect(await enableSteamShareByDefault()).toBe(1);
      expect(await row()).toMatchObject({ steamPlayXpEnabled: true, steamSharePromptShownAt: null });
      expect(await enableSteamShareByDefault()).toBe(0);

      // Déjà relevé avant sa visite : la fenêtre s'ouvre quand même, une seule fois.
      await db.steamPlayDay.create({ data: { communityId, userId, dayKey: "2026-12-29", lastSampleAt: new Date() } });
      await refresh();
      expect(await actions.claimSteamSharePrompt()).not.toBeNull();
      expect(await actions.claimSteamSharePrompt()).toBeNull();

      await refresh();
      await actions.refuseSteamShare();
      expect(await enableSteamShareByDefault()).toBe(0);
      // Ancienne coupure sans refus enregistré, reconnue à son relevé.
      await db.user.update({ where: { id: userId }, data: { steamShareRefusedAt: null, steamSharePromptShownAt: null } });
      expect(await enableSteamShareByDefault()).toBe(0);
      expect((await row()).steamPlayXpEnabled).toBe(false);
    });
  });

  it("profil privé : la vérification relit Steam sans toucher au réglage", async () => {
    await seed({ steamPublic: false });
    expect(await actions.claimSteamSharePrompt()).toMatchObject({ isPublic: false });
    await refresh();
    importSteamLibrary.mockResolvedValueOnce({ status: "private" }).mockResolvedValueOnce({ status: "imported", count: 1, newCount: 1 }).mockRejectedValueOnce(new Error("panne"));
    expect(await actions.recheckSteamPublic()).toBe("private");
    expect(await actions.recheckSteamPublic()).toBe("public");
    expect(await actions.recheckSteamPublic()).toBe("unavailable");
    expect((await row()).steamPlayXpEnabled).toBe(true);
  });

  it("interrupteur éteint, compte non lié ou sans session : aucune écriture ni appel Steam", async () => {
    await seed();
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "false");
    expect(await actions.claimSteamSharePrompt()).toBeNull();
    expect(await actions.refuseSteamShare()).toBe(false);
    expect(await actions.recheckSteamPublic()).toBe("unavailable");
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "true");
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamShareRefusedAt: null, steamSharePromptShownAt: null });
    await db.user.update({ where: { id: userId }, data: { steamId64: null } });
    await refresh();
    expect(await actions.claimSteamSharePrompt()).toBeNull();
    currentUser.value = null;
    expect(await actions.refuseSteamShare()).toBe(false);
    expect(importSteamLibrary).not.toHaveBeenCalled();
  });

  it("couper le partage dans le profil vaut refus, même interrupteur éteint", async () => {
    const { toggleSteamPlayXp } = await import("./actions");
    await seed({ steamPlayXpEnabled: true });
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "false");
    await toggleSteamPlayXp();
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamShareRefusedAt: expect.any(Date) });
  });
});
