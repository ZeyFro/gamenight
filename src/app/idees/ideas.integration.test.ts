import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ auth: vi.fn(), database: vi.fn(), revalidate: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
// Tout accès à la base par le code testé passe par ce mandataire : un interrupteur éteint ne doit PAS y toucher.
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} };
  return { prisma: new Proxy(new Client({ datasourceUrl: TEST_DATABASE_URL }), {
    get(client, key) { mocks.database(key); return Reflect.get(client, key); },
  }) };
});

if (!TEST_DATABASE_URL) console.warn("[idees-ecran] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("boîte à idées : actions et lecture de l'écran (Postgres local)", () => {
  let db: PrismaClient;
  let actions: typeof import("./actions");
  let reads: typeof import("./reads");
  let communityId: string;
  let otherId: string;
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
    await db.$executeRawUnsafe('TRUNCATE "Membership", "Community", "User", "RateLimitWindow", "SensitiveOperationLog" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "");
    vi.stubEnv("ADMIN_DISCORD_IDS", "");
    vi.stubEnv("IDEA_BOX_ENABLED", "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    otherId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    vi.clearAllMocks();
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const member = async (cid = communityId, role: "MEMBER" | "ADMIN" = "MEMBER") => {
    const user = await db.user.create({ data: { discordId: `idees-ecran-${++serial}`, discordName: `Joueur ${serial}` } });
    await db.membership.create({ data: { communityId: cid, userId: user.id, status: "ACTIVE", role } });
    return user;
  };
  const as = (user: { discordId: string }) => mocks.auth.mockResolvedValue({ user: { discordId: user.discordId, sessionCreatedAt: Date.now() } });
  const ideas = async () => {
    const screen = await reads.getIdeasScreen("top", 1);
    if (screen.state !== "ok") throw new Error(screen.state);
    return screen.ideas;
  };

  it("éteinte : ni lecture ni écriture, la base n'est pas touchée", async () => {
    as(await member());
    vi.stubEnv("IDEA_BOX_ENABLED", "");
    mocks.database.mockClear();
    const results = await Promise.all([
      actions.createIdeaAction("T", "B"), actions.updateIdeaAction("i", "T", "B"), actions.deleteIdeaAction("i"),
      actions.supportIdeaAction("i", true), actions.setIdeaStatusAction("i", "DONE", ""), actions.setIdeaHiddenAction("i", true),
    ]);
    expect(results.every((result) => !result.ok)).toBe(true);
    expect((await reads.getIdeasScreen("top", 1)).state).not.toBe("ok");
    expect(mocks.database).not.toHaveBeenCalled();
    expect(await db.idea.count()).toBe(0);
  });

  it("proposer, soutenir puis retirer ; seule l'écriture d'une idée rafraîchit la page", async () => {
    const [author, fan] = [await member(), await member()];
    as(author);
    expect(await actions.createIdeaAction("Un tournoi", "Le samedi")).toEqual({ ok: true });
    expect(mocks.revalidate.mock.calls).toEqual([["/idees"]]);
    const [{ id }] = await ideas();
    expect(await actions.supportIdeaAction(id, true)).toMatchObject({ ok: false, error: "Tu ne peux pas soutenir ta propre idée." });
    as(fan);
    expect(await actions.supportIdeaAction(id, true)).toEqual({ ok: true });
    expect(await ideas()).toMatchObject([{ supports: 1, supportedByMe: true, canEdit: false }]);
    expect(await actions.supportIdeaAction(id, false)).toEqual({ ok: true });
    expect(await ideas()).toMatchObject([{ supports: 0, supportedByMe: false }]);
    expect(mocks.revalidate).toHaveBeenCalledOnce();
  });

  it("chaque refus est expliqué : texte vide, trop long, 4e idée du jour, idée d'un autre, action d'admin", async () => {
    const [author, other] = [await member(), await member()];
    as(author);
    expect(await actions.createIdeaAction("", "B")).toMatchObject({ ok: false });
    expect(await actions.createIdeaAction("T".repeat(81), "B")).toMatchObject({ ok: false });
    // Caractère nul : refus en français, jamais une erreur 500 de PostgreSQL.
    for (const refused of [actions.supportIdeaAction("a\u0000", true), actions.deleteIdeaAction("a\u0000"), actions.setIdeaHiddenAction("a\u0000", true)]) expect(await refused).toMatchObject({ ok: false, reason: "invalid" });
    for (let index = 0; index < 3; index++) expect(await actions.createIdeaAction(`T${index}`, "B")).toEqual({ ok: true });
    expect(await actions.createIdeaAction("T4", "B")).toMatchObject({ ok: false, error: expect.stringContaining("3 idées") });
    const [{ id }] = await ideas();
    as(other);
    expect(await actions.updateIdeaAction(id, "Volée", "B")).toMatchObject({ ok: false });
    expect(await actions.deleteIdeaAction(id)).toMatchObject({ ok: false });
    expect(await actions.setIdeaStatusAction(id, "DONE", "")).toMatchObject({ ok: false, error: "Cette action est réservée aux admins." });
    expect(await actions.setIdeaHiddenAction(id, true)).toMatchObject({ ok: false });
    expect(await db.idea.count({ where: { status: "NEW", hiddenAt: null, title: { startsWith: "T" } } })).toBe(3);
  });

  it("l'admin change l'état et masque ; un autre serveur ne voit ni ne touche rien", async () => {
    const [author, admin, stranger] = [await member(), await member(communityId, "ADMIN"), await member(otherId, "ADMIN")];
    as(author);
    await actions.createIdeaAction("Un tournoi", "Le samedi");
    const [{ id }] = await ideas();
    as(stranger);
    expect(await ideas()).toEqual([]);
    expect(await actions.supportIdeaAction(id, true)).toMatchObject({ ok: false });
    expect(await actions.setIdeaHiddenAction(id, true)).toMatchObject({ ok: false });
    as(admin);
    expect(await actions.setIdeaStatusAction(id, "REFUSED", "")).toMatchObject({ ok: false });
    expect(await actions.setIdeaStatusAction(id, "REFUSED", "Trop cher")).toEqual({ ok: true });
    expect(await actions.setIdeaHiddenAction(id, true)).toEqual({ ok: true });
    expect(await db.sensitiveOperationLog.count()).toBe(2);
    as(author);
    expect(await ideas()).toEqual([]);
  });
});
