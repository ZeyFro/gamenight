import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MissionScope, MissionStatus, PrismaClient } from "@prisma/client";
import { missionPeriodKey } from "@/lib/missions/rules";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ auth: vi.fn(), database: vi.fn(), revalidate: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));
// Tout accès à la base par le code testé passe par ce mandataire : un interrupteur éteint ne doit PAS y toucher.
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} };
  return { prisma: new Proxy(new Client({ datasourceUrl: TEST_DATABASE_URL }), {
    get(client, key) { mocks.database(key); return Reflect.get(client, key); },
  }) };
});

if (!TEST_DATABASE_URL) console.warn("[missions-ecrans] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("missions : actions et lecture des écrans (Postgres local)", () => {
  let db: PrismaClient;
  let actions: typeof import("./actions");
  let reads: typeof import("./reads");
  let communityId: string;
  let otherCommunityId: string;
  let userId: string;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    const { PrismaClient: Client } = await import("@prisma/client");
    db = new Client({ datasourceUrl: TEST_DATABASE_URL });
    actions = await import("./actions");
    reads = await import("./reads");
  });
  afterAll(async () => {
    await db?.$disconnect();
    await (await import("@/lib/prisma")).prisma.$disconnect?.();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "");
    vi.stubEnv("MISSIONS_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherCommunityId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    userId = await signInNewUser([communityId]);
    await db.card.create({ data: { code: "carte", name: "Carte", rarity: "COMMON" } }); // sans carte tirable : no-cards.integration.test.ts
    vi.clearAllMocks();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const signInNewUser = async (communities: string[]) => {
    const user = await db.user.create({ data: { discordId: `mission-${++serial}`, discordName: `Joueur ${serial}` } });
    for (const id of communities) await db.membership.create({ data: { communityId: id, userId: user.id, status: "ACTIVE" } });
    mocks.auth.mockResolvedValue({ user: { discordId: user.discordId, sessionCreatedAt: Date.now() } });
    return user.id;
  };
  const assign = async (scope: MissionScope, statuses: MissionStatus[], cid = communityId) => {
    await db.missionAssignment.createMany({ data: statuses.map((status, slot) => ({
      communityId: cid, userId, scope, periodKey: missionPeriodKey(scope, new Date()), slot, missionType: "BOOSTER_OPENED", target: 1, progress: status === "COMPLETED" ? 1 : 0, status,
    })) });
  };
  const boosters = async () => (await db.boosterBalance.findUnique({ where: { communityId_userId: { communityId, userId } } }))?.count ?? 0;

  const CHESTS = { openDailyChestAction: () => actions.openDailyChestAction(), openWeeklyChestAction: () => actions.openWeeklyChestAction() };
  const CALLS = { getMissionsScreen: () => reads.getMissionsScreen(), ...CHESTS };
  type Call = () => Promise<{ state: string } | { ok: boolean }>;
  const refusal = (name: string, reason: string) => (name.endsWith("Action") ? { ok: false, reason, error: expect.any(String) } : { state: reason });

  it("toutes les fonctions exportées sont couvertes par les tests d'accès", () => {
    expect(Object.keys({ ...actions, ...reads }).sort()).toEqual(Object.keys(CALLS).sort());
  });

  it.each(Object.entries<Call>(CALLS))("%s : MISSIONS_ENABLED éteint, ni session ni base touchées", async (name, call) => {
    vi.stubEnv("MISSIONS_ENABLED", "");
    expect(await call()).toEqual(refusal(name, "disabled"));
    expect(mocks.auth).not.toHaveBeenCalled();
    expect(mocks.database).not.toHaveBeenCalled();
  });

  it.each(Object.entries<Call>(CHESTS))("%s : TCG_ENABLED éteint, ni session ni base touchées", async (name, call) => {
    vi.stubEnv("TCG_ENABLED", "");
    expect(await call()).toEqual(refusal(name, "disabled"));
    expect(mocks.auth).not.toHaveBeenCalled();
    expect(mocks.database).not.toHaveBeenCalled();
  });

  it.each(Object.entries<Call>(CALLS))("%s : non connecté, puis non-membre", async (name, call) => {
    mocks.auth.mockResolvedValue(null);
    expect(await call()).toEqual(refusal(name, "signed_out"));
    await signInNewUser([]);
    expect(await call()).toEqual(refusal(name, "not_member"));
    expect(await db.missionAssignment.count()).toBe(0);
  });

  it("première lecture : tire les missions une fois, puis renvoie les mêmes ; aucun booster crédité", async () => {
    const [first, second] = [await reads.getMissionsScreen(), await reads.getMissionsScreen()];
    if (first.state !== "ok" || second.state !== "ok") throw new Error("lecture refusée");
    expect(first.daily.missions.length).toBeGreaterThan(0);
    expect(first.weekly.missions).toHaveLength(3);
    expect(second.daily.missions).toEqual(first.daily.missions);
    expect(second.weekly.missions).toEqual(first.weekly.missions);
    expect(first.chests).toMatchObject({ state: "ok", daily: { state: "LOCKED" }, weekly: { total: 3, tiers: [{ required: 2, state: "LOCKED" }, { required: 3, state: "LOCKED" }] } });
    expect(first.daily.resetsAt.getTime()).toBeGreaterThan(Date.now());
    expect(first.weekly.resetsAt.getTime()).toBeGreaterThanOrEqual(first.daily.resetsAt.getTime());
    expect(await db.missionAssignment.count()).toBe(first.daily.missions.length + 3);
    expect(await boosters()).toBe(0);
  });

  it("jeu de cartes fermé : missions lisibles, coffres « disabled » ; missions du jour complétées par les réserves", async () => {
    vi.stubEnv("TCG_ENABLED", "");
    const screen = await reads.getMissionsScreen();
    expect(screen).toMatchObject({ state: "ok", chests: { state: "disabled" } });
    if (screen.state !== "ok") throw new Error("lecture refusée");
    expect(screen.daily.missions.map((m) => m.missionType)).toEqual(expect.arrayContaining(["AVAILABILITY_SET", "WISHLIST_PROPOSED"]));
  });

  it("coffre du jour : refusé, ouvert une seule fois malgré deux clics, puis déjà ouvert", async () => {
    await assign("DAILY", ["COMPLETED", "ACTIVE"]);
    expect(await actions.openDailyChestAction()).toMatchObject({ ok: false, reason: "refused" });
    expect(mocks.revalidate).not.toHaveBeenCalled();
    await db.missionAssignment.updateMany({ data: { status: "COMPLETED" } });
    expect(await reads.getMissionsScreen()).toMatchObject({ chests: { daily: { state: "CLAIMABLE" } } });
    const results = await Promise.all([actions.openDailyChestAction(), actions.openDailyChestAction()]);
    expect(results.filter((result) => result.ok)).toEqual([{ ok: true, boosters: 1 }]);
    expect(mocks.revalidate.mock.calls).toEqual([["/missions"], ["/cartes"]]);
    expect(await boosters()).toBe(1);
    expect(await reads.getMissionsScreen()).toMatchObject({ chests: { daily: { state: "CLAIMED" } } });
  });

  it("coffre de la semaine : palier 1, puis palier 2, sans double crédit", async () => {
    await assign("WEEKLY", ["COMPLETED", "COMPLETED", "ACTIVE"]);
    expect(await actions.openWeeklyChestAction()).toEqual({ ok: true, boosters: 1, credited: 1 });
    expect(await reads.getMissionsScreen()).toMatchObject({ chests: { weekly: { completed: 2, tiers: [{ state: "CLAIMED" }, { state: "LOCKED", progress: 2 }] } } });
    await db.missionAssignment.updateMany({ where: { scope: "WEEKLY" }, data: { status: "COMPLETED" } });
    expect(await actions.openWeeklyChestAction()).toEqual({ ok: true, boosters: 2, credited: 1 });
    expect(await actions.openWeeklyChestAction()).toMatchObject({ ok: false, reason: "refused" });
    expect(await boosters()).toBe(2);
  });

  it("isolation : les missions terminées d'une autre communauté n'ouvrent rien", async () => {
    await db.membership.create({ data: { communityId: otherCommunityId, userId, status: "ACTIVE" } });
    await assign("DAILY", ["COMPLETED"], otherCommunityId);
    await assign("WEEKLY", ["COMPLETED"], otherCommunityId);
    expect(await actions.openDailyChestAction()).toMatchObject({ ok: false, reason: "refused" });
    expect(await actions.openWeeklyChestAction()).toMatchObject({ ok: false, reason: "refused" });
    expect(await db.boosterBalance.count()).toBe(0);
  });

  it("limite de débit : 10 essais de coffre par minute", async () => {
    for (let i = 0; i < 10; i += 1) expect(await actions.openDailyChestAction()).toMatchObject({ reason: "refused" });
    await assign("DAILY", ["COMPLETED"]);
    expect(await actions.openDailyChestAction()).toMatchObject({ ok: false, reason: "rate_limited" });
    expect(await boosters()).toBe(0);
  });
});
