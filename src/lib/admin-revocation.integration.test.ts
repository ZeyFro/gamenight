import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Révocation admin de bout en bout (Postgres local isolé, jamais Neon) : seul `auth()` est mocké.
 * Suite SKIPPÉE sans TEST_DATABASE_URL.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/auth", () => ({ auth: authMock }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  return { prisma: new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) };
});
if (!TEST_DATABASE_URL) console.warn("[admin-revocation.integration.test] TEST_DATABASE_URL absente — suite SKIPPÉE : la révocation N'EST PAS validée.");

describe.skipIf(!TEST_DATABASE_URL)("révocation admin (Postgres isolée)", () => {
  let db: import("@prisma/client").PrismaClient;
  let requireAdmin: typeof import("@/lib/admin").requireAdmin;
  let hasAdminAccess: typeof import("@/lib/admin").hasAdminAccess;
  let revokeAdminAccess: typeof import("@/lib/admin-revocation").revokeAdminAccess;
  let getEffective: typeof import("@/lib/admin-revocation").getEffectiveAdminDiscordIds;
  let communityId: string;

  const REVOKED = "900000000000000001";
  const KEPT = "900000000000000002";
  const ACTOR = "900000000000000003";

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    ({ requireAdmin, hasAdminAccess } = await import("@/lib/admin"));
    ({ revokeAdminAccess, getEffectiveAdminDiscordIds: getEffective } = await import("@/lib/admin-revocation"));
    communityId = await (await import("@/lib/default-community")).getDefaultCommunityId();
  });
  afterAll(async () => { await db.$disconnect(); });
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubEnv("ADMIN_DISCORD_IDS", `${REVOKED},${KEPT}`);
    await db.sensitiveOperationLog.deleteMany({ where: { action: "admin.revoke" } });
    await db.$executeRawUnsafe(`TRUNCATE "User" CASCADE`);
  });

  async function member(discordId: string, role: "USER" | "ADMIN") {
    const user = await db.user.create({ data: { discordId, discordName: discordId, role } });
    await db.membership.create({ data: { userId: user.id, communityId, status: "ACTIVE" } });
    return user;
  }
  const session = (discordId: string) => ({ user: { discordId, sessionCreatedAt: Date.now() - 60_000 } });

  it("sanity : admin non révoqué (role + liste) inchangé", async () => {
    await member(REVOKED, "ADMIN");
    await member(KEPT, "ADMIN");
    authMock.mockResolvedValue(session(KEPT));
    expect((await requireAdmin())?.discordId).toBe(KEPT);
    expect(await hasAdminAccess()).toBe(true);
  });

  it("ex-admin avec JWT encore valide : refusé dès la requête suivante (requireAdmin et hasAdminAccess)", async () => {
    await member(REVOKED, "ADMIN");
    const actor = await member(ACTOR, "ADMIN");
    authMock.mockResolvedValue(session(REVOKED));
    expect(await requireAdmin()).not.toBeNull();

    expect(await revokeAdminAccess(actor.id, REVOKED)).toBe("ok");

    authMock.mockResolvedValue(session(REVOKED)); // même jeton, émis avant la révocation
    expect(await requireAdmin()).toBeNull();
    expect(await hasAdminAccess()).toBe(false);
    const row = await db.user.findUniqueOrThrow({ where: { discordId: REVOKED } });
    expect(row.role).toBe("USER");
    expect(row.forceReloginAt).not.toBeNull();
  });

  it("un autre admin n'est pas touché par la révocation", async () => {
    await member(REVOKED, "ADMIN");
    const kept = await member(KEPT, "ADMIN");
    const actor = await member(ACTOR, "ADMIN");
    await revokeAdminAccess(actor.id, REVOKED);
    authMock.mockResolvedValue(session(KEPT));
    expect((await requireAdmin())?.id).toBe(kept.id);
  });

  it("compte de secours révoqué : toujours dans ADMIN_DISCORD_IDS mais plus admin, même après une nouvelle session", async () => {
    await member(REVOKED, "USER"); // admin uniquement par la liste d'environnement
    const actor = await member(ACTOR, "ADMIN");
    authMock.mockResolvedValue(session(REVOKED));
    expect(await requireAdmin()).not.toBeNull();

    await revokeAdminAccess(actor.id, REVOKED);
    // Nouvelle connexion : session créée APRÈS la révocation.
    authMock.mockResolvedValue({ user: { discordId: REVOKED, sessionCreatedAt: Date.now() + 1000 } });
    expect(await requireAdmin()).toBeNull();
    expect(await hasAdminAccess()).toBe(false);
    expect((await getEffective()).has(REVOKED)).toBe(false);
    expect((await getEffective()).has(KEPT)).toBe(true);
  });

  it("compte de secours révoqué sans communauté : pas d'accès plateforme", async () => {
    await db.user.create({ data: { discordId: REVOKED, discordName: "x" } });
    const actor = await member(ACTOR, "ADMIN");
    await revokeAdminAccess(actor.id, REVOKED);
    authMock.mockResolvedValue({ user: { discordId: REVOKED, sessionCreatedAt: Date.now() + 1000 } });
    expect(await requireAdmin()).toBeNull();
  });

  it("révocation d'un compte listé jamais connecté : marqueur écrit, liste neutralisée", async () => {
    const actor = await member(ACTOR, "ADMIN");
    expect(await revokeAdminAccess(actor.id, REVOKED)).toBe("ok");
    expect((await getEffective()).has(REVOKED)).toBe(false);
    const log = await db.sensitiveOperationLog.findFirstOrThrow({ where: { action: "admin.revoke" } });
    expect(log.target).toBe(REVOKED);
    expect(log.actorId).toBe(actor.id);
  });

  it("refus : identifiant invalide, auto-révocation ; rien n'est écrit", async () => {
    const actor = await member(ACTOR, "ADMIN");
    expect(await revokeAdminAccess(actor.id, "pas-un-id")).toBe("invalid");
    expect(await revokeAdminAccess(actor.id, ACTOR)).toBe("self");
    expect(await db.sensitiveOperationLog.count({ where: { action: "admin.revoke" } })).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { discordId: ACTOR } })).role).toBe("ADMIN");
  });

  it("ré-octroi explicite : role ADMIN remis en base redonne l'accès", async () => {
    const user = await member(REVOKED, "ADMIN");
    const actor = await member(ACTOR, "ADMIN");
    await revokeAdminAccess(actor.id, REVOKED);
    await db.user.update({ where: { id: user.id }, data: { role: "ADMIN", forceReloginAt: null } });
    authMock.mockResolvedValue({ user: { discordId: REVOKED, sessionCreatedAt: Date.now() + 1000 } });
    expect(await requireAdmin()).not.toBeNull();
  });
});
