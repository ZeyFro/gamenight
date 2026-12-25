import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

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

if (!TEST_DATABASE_URL) console.warn("[pass-ecran] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("pass de saison : action et lecture de l'écran (Postgres local)", () => {
  let db: PrismaClient;
  let actions: typeof import("./actions");
  let reads: typeof import("./reads");
  let communityId: string;
  let otherId: string;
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
    await db.$executeRawUnsafe('TRUNCATE "Membership", "Community", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "");
    vi.stubEnv("SEASON_PASS_ENABLED", "true");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "");
    vi.stubEnv("TCG_ENABLED", "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    userId = await signIn([communityId]);
    vi.clearAllMocks();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const signIn = async (communities: string[]) => {
    const user = await db.user.create({ data: { discordId: `pass-ecran-${++serial}`, discordName: `Joueur ${serial}` } });
    for (const id of communities) await db.membership.create({ data: { communityId: id, userId: user.id, status: "ACTIVE" } });
    mocks.auth.mockResolvedValue({ user: { discordId: user.discordId, sessionCreatedAt: Date.now() } });
    return user.id;
  };
  /** Une mission de la semaine vaut 30 points : au moins un palier, en toute saison. */
  const weekly = (count: number, cid = communityId) => db.missionAssignment.createMany({
    data: Array.from({ length: count }, () => ({ communityId: cid, userId, scope: "WEEKLY" as const, periodKey: `p${++serial}`, slot: 0, missionType: "TEST", target: 1, status: "COMPLETED" as const, completedAt: new Date() })),
  });
  const claims = () => db.seasonPassClaim.count({ where: { userId } });

  it("éteint : ni session ni base touchées", async () => {
    vi.stubEnv("SEASON_PASS_ENABLED", "");
    expect(await reads.getSeasonPassScreen()).toEqual({ state: "disabled" });
    expect(await actions.claimSeasonPassAction(null)).toMatchObject({ ok: false, reason: "disabled" });
    expect(mocks.auth).not.toHaveBeenCalled();
    expect(mocks.database).not.toHaveBeenCalled();
  });

  it("non connecté, puis non-membre : refusé", async () => {
    mocks.auth.mockResolvedValue(null);
    expect(await reads.getSeasonPassScreen()).toEqual({ state: "signed_out" });
    expect(await actions.claimSeasonPassAction(1)).toMatchObject({ ok: false, reason: "signed_out" });
    await signIn([]);
    expect(await actions.claimSeasonPassAction(1)).toMatchObject({ ok: false, reason: "not_member" });
  });

  it("entrée invalide, palier trop haut, cosmétique bloqué : rien n'est donné", async () => {
    await weekly(1);
    for (const input of [0, 1.5, "1", undefined]) expect(await actions.claimSeasonPassAction(input as number)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await actions.claimSeasonPassAction(29)).toMatchObject({ ok: false, reason: "refused", error: expect.stringContaining("manque des points") });
    expect(await actions.claimSeasonPassAction(10)).toMatchObject({ ok: false, reason: "refused", error: expect.stringContaining("pas encore disponible") });
    expect(await claims()).toBe(0);
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });

  it("« tout récupérer » donne chaque palier atteint une fois, même en double clic, et laisse le cosmétique", async () => {
    await weekly(40);
    const results = await Promise.all([actions.claimSeasonPassAction(null), actions.claimSeasonPassAction(null)]);
    expect(results.flatMap((result) => (result.ok ? result.rewards : []))).toHaveLength(27);
    expect(await claims()).toBe(27);
    expect((await db.boosterBalance.findFirstOrThrow({ where: { userId } })).count).toBe(10);
    expect(await db.xpEvent.count({ where: { userId, reason: "SEASON_PASS" } })).toBe(7);
    expect(await actions.claimSeasonPassAction(null)).toMatchObject({ ok: false, reason: "refused" });
    const screen = await reads.getSeasonPassScreen();
    if (screen.state !== "ok") throw new Error(screen.state);
    expect(screen.tiers.filter(({ state }) => state === "BLOCKED").map(({ tier }) => tier)).toEqual([10, 20, 30]);
  }, 30_000);

  it("cartes fermées : seule l'XP est donnée, les boosters restent à récupérer plus tard", async () => {
    vi.stubEnv("TCG_ENABLED", "");
    await weekly(40);
    const result = await actions.claimSeasonPassAction(null);
    expect(result.ok && result.rewards.every(({ kind }) => kind === "XP")).toBe(true);
    expect(await claims()).toBe(7);
  });

  it("isolation : l'activité d'un autre serveur ne donne rien ici", async () => {
    await db.membership.create({ data: { communityId: otherId, userId, status: "ACTIVE" } });
    await weekly(5, otherId);
    expect(await actions.claimSeasonPassAction(1)).toMatchObject({ ok: false, reason: "refused" });
    expect(await claims()).toBe(0);
  });
});
