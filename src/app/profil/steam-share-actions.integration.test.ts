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

  it("un seul affichage, même avec deux onglets en même temps, et rien d'activé", async () => {
    await seed();
    const offers = await Promise.all([actions.claimSteamSharePrompt(), actions.claimSteamSharePrompt()]);
    expect(offers.filter(Boolean)).toHaveLength(1);
    // Membre d'aucune communauté : aucune XP annoncée, même interrupteur allumé.
    expect(offers.find(Boolean)).toMatchObject({ xp: false, isPublic: true, privacyUrl: "https://steamcommunity.com/profiles/76561198000000888/edit/settings" });
    expect(await actions.claimSteamSharePrompt()).toBeNull();
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamShareRefusedAt: null, steamSharePromptShownAt: expect.any(Date) });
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

  it("« Partager » active le même réglage que le profil", async () => {
    await seed();
    expect(await actions.answerSteamShare("share")).toBe(true);
    expect((await row()).steamPlayXpEnabled).toBe(true);
  });

  it("« Non merci » est mémorisé : plus d'affichage, même après remise à zéro par une nouvelle liaison", async () => {
    await seed();
    expect(await actions.answerSteamShare("refuse")).toBe(true);
    await db.user.update({ where: { id: userId }, data: { steamSharePromptShownAt: null } });
    await refresh();
    expect(await actions.claimSteamSharePrompt()).toBeNull();
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamShareRefusedAt: expect.any(Date) });
  });

  it("profil privé : pas de partage ; la vérification relit Steam sans activer", async () => {
    await seed({ steamPublic: false });
    expect(await actions.claimSteamSharePrompt()).toMatchObject({ isPublic: false });
    expect(await actions.answerSteamShare("share")).toBe(false);
    importSteamLibrary.mockResolvedValueOnce({ status: "private" }).mockResolvedValueOnce({ status: "imported", count: 1, newCount: 1 }).mockRejectedValueOnce(new Error("panne"));
    expect(await actions.recheckSteamPublic()).toBe("private");
    expect(await actions.recheckSteamPublic()).toBe("public");
    expect(await actions.recheckSteamPublic()).toBe("unavailable");
    expect((await row()).steamPlayXpEnabled).toBe(false);
  });

  it("interrupteur éteint, compte non lié, déjà partagé ou valeur falsifiée : aucune écriture ni appel Steam", async () => {
    await seed();
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "false");
    expect(await actions.claimSteamSharePrompt()).toBeNull();
    expect(await actions.answerSteamShare("share")).toBe(false);
    expect(await actions.answerSteamShare("refuse")).toBe(false);
    expect(await actions.recheckSteamPublic()).toBe("unavailable");
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "true");
    expect(await actions.answerSteamShare("oui" as never)).toBe(false);
    expect(await row()).toMatchObject({ steamPlayXpEnabled: false, steamShareRefusedAt: null, steamSharePromptShownAt: null });
    await db.user.update({ where: { id: userId }, data: { steamId64: null } });
    await refresh();
    expect(await actions.claimSteamSharePrompt()).toBeNull();
    currentUser.value = null;
    expect(await actions.answerSteamShare("share")).toBe(false);
    expect(importSteamLibrary).not.toHaveBeenCalled();
  });

  it("couper le partage dans le profil vaut refus ; interrupteur éteint, rien de plus n'est écrit", async () => {
    const { toggleSteamPlayXp } = await import("./actions");
    await seed({ steamPlayXpEnabled: true });
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "false");
    await toggleSteamPlayXp();
    expect((await row()).steamShareRefusedAt).toBeNull();
    vi.stubEnv("STEAM_SHARE_PROMPT_ENABLED", "true");
    await db.user.update({ where: { id: userId }, data: { steamPlayXpEnabled: true } });
    await refresh();
    await toggleSteamPlayXp();
    expect((await row()).steamShareRefusedAt).toEqual(expect.any(Date));
  });
});
