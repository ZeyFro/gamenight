import type { AuthConfig } from "@auth/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { AccountBlobOps } from "@/lib/account-deletion";

/**
 * C109 — accueil d'un nouveau membre : sortie puis retour sur le serveur, et surtout SUPPRESSION du compte GameNight puis nouvelle connexion
 * (même identifiant Discord). Vraie base PostgreSQL isolée (`TEST_DATABASE_URL`, jamais Neon), vraie fonction `signIn` d'Auth.js (seuls la liste
 * des serveurs Discord, la configuration `next-auth` et le journal sont simulés), vraie suppression de compte. Suite SKIPPÉE sans
 * `TEST_DATABASE_URL` : le cycle n'est alors PAS validé par cette exécution.
 *
 * Hors de portée d'un test : le règlement YAGPDB et l'attribution du rôle Régulars sont dans Discord (à vérifier en réel).
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

const mocks = vi.hoisted(() => ({ config: null as AuthConfig | null, guilds: [] as string[], warn: vi.fn(), error: vi.fn(), http: vi.fn() }));
vi.mock("next-auth", () => ({ default: (config: AuthConfig) => {
  mocks.config = config;
  return { handlers: {}, signIn: vi.fn(), signOut: vi.fn(), auth: vi.fn() };
} }));
vi.mock("@vercel/blob", () => ({ del: vi.fn(), list: vi.fn(), head: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  return { prisma: new Client({ datasourceUrl: TEST_DATABASE_URL }) };
});
vi.mock("@/lib/default-community", () => ({ ensureDefaultCommunityRecord: vi.fn().mockResolvedValue({}) }));
vi.mock("@/lib/logger", () => ({ logger: { warn: mocks.warn, error: mocks.error, info: vi.fn() } }));
if (!TEST_DATABASE_URL) console.warn("[auth.reconnexion] TEST_DATABASE_URL absente : suite SKIPPÉE, C109 NON validé sur SQL réel.");

const GUILD = "666666666666666666";
const DISCORD_ID = "777777777777777777";
const TABLES = 'TRUNCATE "User", "Community", "Game", "AccountDeletionLog" CASCADE';

describe.skipIf(!TEST_DATABASE_URL)("C109 : retour sur le serveur et reconnexion après suppression du compte", () => {
  let db: PrismaClient;
  let deletion: typeof import("@/lib/account-deletion");
  const blobOps: AccountBlobOps = { listPublicUrls: vi.fn().mockResolvedValue([]), deletePublic: vi.fn().mockResolvedValue(undefined), deletePrivate: vi.fn().mockResolvedValue(undefined) };
  let communityId = "";

  const signIn = (name = "NouvelleRecrue") => mocks.config!.callbacks!.signIn!({
    user: { id: DISCORD_ID, name, image: null },
    profile: { id: DISCORD_ID, username: name },
    account: { provider: "discord", providerAccountId: DISCORD_ID, type: "oauth", access_token: "jeton-simule", scope: "identify email guilds" },
  });

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    deletion = await import("@/lib/account-deletion");
    await import("./auth");
  });
  afterAll(async () => { await db?.$executeRawUnsafe(TABLES); await db?.$disconnect(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  beforeEach(async () => {
    vi.clearAllMocks();
    await db.$executeRawUnsafe(TABLES);
    communityId = (await db.community.create({ data: { slug: "c109", name: "Serveur C109", status: "ACTIVE", discordGuildId: GUILD } })).id;
    mocks.guilds = [GUILD];
    mocks.http.mockImplementation(async () => Response.json(mocks.guilds.map((id) => ({ id }))));
    vi.stubGlobal("fetch", mocks.http);
    vi.stubEnv("ADMIN_DISCORD_IDS", "");
  });

  const accountOf = () => db.user.findMany({ where: { discordId: DISCORD_ID } });

  it("première connexion : compte créé, appartenance ACTIVE, profil vierge", async () => {
    expect(await signIn()).toBe(true);
    const [user] = await accountOf();
    expect(user).toMatchObject({ discordName: "NouvelleRecrue", xpTotal: 0, onboardingCompleted: false, steamId64: null });
    expect(await db.membership.findMany({ where: { userId: user.id }, select: { communityId: true, status: true } })).toEqual([{ communityId, status: "ACTIVE" }]);
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("sortie puis retour sur le serveur : refusé tant qu'il n'est plus membre (appartenance LEFT), le même compte est réactivé au retour, sans doublon", async () => {
    expect(await signIn()).toBe(true);
    const [first] = await accountOf();
    mocks.guilds = [];
    expect(await signIn()).toBe(false);
    expect((await db.membership.findFirstOrThrow({ where: { userId: first.id } })).status).toBe("LEFT");
    mocks.guilds = [GUILD];
    expect(await signIn()).toBe(true);
    const accounts = await accountOf();
    expect(accounts.map((account) => account.id)).toEqual([first.id]);
    expect(await db.membership.findMany({ where: { userId: first.id }, select: { status: true } })).toEqual([{ status: "ACTIVE" }]);
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("suppression du compte GameNight puis retour : nouveau compte vierge, sans aucune donnée résiduelle, sans erreur", async () => {
    expect(await signIn("AncienPseudo")).toBe(true);
    const [old] = await accountOf();
    // Données personnelles de l'ancien compte.
    const game = await db.game.create({ data: { name: "Jeu C109", source: "MANUAL", addedById: old.id } });
    await db.user.update({ where: { id: old.id }, data: { steamId64: "76561198000000109", psnId: "psn_c109", playHabits: ["WEEKEND"], xpTotal: 250, onboardingCompleted: true, languages: ["FR"] } });
    await db.userGame.create({ data: { userId: old.id, gameId: game.id } });
    await db.weeklyAvailability.create({ data: { userId: old.id, dayOfWeek: 3, startTime: "20:00", endTime: "22:00" } });
    await db.communityMemberStats.create({ data: { communityId, userId: old.id, xpTotal: 250 } });
    await db.notification.create({ data: { userId: old.id, type: "REMINDER", title: "Avant suppression", message: "privé", communityId } });
    await db.userProfileVisibility.create({ data: { userId: old.id, visibility: "HIDDEN" } });

    expect((await deletion.deleteAccount(old.id, { blobOps })).status).toBe("deleted");
    const tombstone = await db.user.findUniqueOrThrow({ where: { id: old.id } });
    expect(tombstone.discordId.startsWith("deleted:")).toBe(true);
    expect(await db.membership.count({ where: { userId: old.id } })).toBe(0);
    expect(mocks.error).not.toHaveBeenCalled();

    // Retour : le même identifiant Discord obtient un NOUVEAU compte.
    expect(await signIn("NouveauPseudo")).toBe(true);
    const accounts = await accountOf();
    expect(accounts).toHaveLength(1);
    const fresh = accounts[0];
    expect(fresh.id).not.toBe(old.id);
    expect(fresh).toMatchObject({ discordName: "NouveauPseudo", xpTotal: 0, onboardingCompleted: false, steamId64: null, psnId: null, playHabits: [], languages: [] });
    expect(await db.membership.findMany({ where: { userId: fresh.id }, select: { communityId: true, status: true } })).toEqual([{ communityId, status: "ACTIVE" }]);
    // Aucune donnée résiduelle sur le nouveau compte, ni sur l'ancien.
    for (const userId of [fresh.id, old.id]) {
      expect(await db.userGame.count({ where: { userId } })).toBe(0);
      expect(await db.weeklyAvailability.count({ where: { userId } })).toBe(0);
      expect(await db.communityMemberStats.count({ where: { userId } })).toBe(0);
      expect(await db.notification.count({ where: { userId } })).toBe(0);
      expect(await db.userProfileVisibility.count({ where: { userId } })).toBe(0);
    }
    // L'ancien compte reste anonymisé : jamais réactivé par la reconnexion.
    expect(await db.user.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({ discordName: "Ancien membre", steamId64: null, psnId: null });
    // Une troisième connexion retrouve le même nouveau compte.
    expect(await signIn("NouveauPseudo")).toBe(true);
    expect((await accountOf()).map((account) => account.id)).toEqual([fresh.id]);
    expect(mocks.error).not.toHaveBeenCalled();
  });
});
