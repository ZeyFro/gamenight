import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
vi.mock("@/lib/error-log", () => ({ persistServerError: vi.fn() }));
// Le module des missions est en panne totale : aucun évènement hôte ne doit en pâtir.
const broken = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/missions/progress-service", () => ({
  recordMissionProgress: vi.fn(async () => { broken.calls += 1; throw new Error("panne missions simulée"); }),
}));
const logged = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/logger", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/logger")>();
  return { ...real, logger: { ...real.logger, error: logged.error } };
});
if (!TEST_DATABASE_URL) console.warn("[missions-panne] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("missions : une panne n'empêche jamais l'évènement hôte (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let booster: typeof import("@/lib/tcg/booster-service");
  let dup: typeof import("@/lib/tcg/duplicate-service");
  let bonus: typeof import("@/lib/session-validated-bonus");
  let communityId: string;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    booster = await import("@/lib/tcg/booster-service");
    dup = await import("@/lib/tcg/duplicate-service");
    bonus = await import("@/lib/session-validated-bonus");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    vi.stubEnv("MISSIONS_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    broken.calls = 0; logged.error.mockClear();
    await db.$executeRawUnsafe('TRUNCATE "Card", "XpEvent", "CommunityMemberStats", "Membership", "Community", "User" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const makeUser = async () => {
    const u = await db.user.create({ data: { discordId: `mf-${++serial}`, discordName: `Joueur ${serial}` } });
    await db.membership.create({ data: { communityId, userId: u.id, status: "ACTIVE" } });
    return u;
  };

  it("booster, recyclage, fabrication et soirée validée réussissent malgré la panne, qui est journalisée", async () => {
    const a = await makeUser();
    const b = await makeUser();
    const card = await db.card.create({ data: { code: "mf-1", name: "Carte", rarity: "COMMON" } });
    await db.boosterBalance.create({ data: { communityId, userId: a.id, count: 1 } });
    expect((await booster.openBooster(a.id, communityId)).ok).toBe(true);
    await db.cardInventory.updateMany({ where: { userId: a.id, cardId: card.id }, data: { quantity: 5 } });
    expect((await dup.recycleDuplicates(a.id, communityId, card.id, 2)).ok).toBe(true);
    await db.fragmentBalance.updateMany({ where: { communityId, userId: a.id, rarity: "COMMON" }, data: { amount: 100 } });
    await db.card.create({ data: { code: "mf-2", name: "Manquante", rarity: "COMMON" } });
    expect((await dup.craftMissingCard(a.id, communityId, { gameKey: "autres", rarity: "COMMON" })).ok).toBe(true);
    expect(await bonus.awardSessionValidatedBonus({ id: "s-panne", communityId, createdById: a.id }, [a.id, b.id])).toBe(2);
    expect(broken.calls).toBeGreaterThanOrEqual(5);
    expect(logged.error).toHaveBeenCalledWith("missions-progress", expect.any(Error), expect.objectContaining({ hook: expect.any(String) }));
    expect(await db.xpEvent.count({ where: { reason: "SESSION_VALIDATED_BONUS" } })).toBe(2);
  });
});
