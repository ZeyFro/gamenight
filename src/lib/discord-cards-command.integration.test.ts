import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ edit: vi.fn() }));
vi.mock("@/lib/discord-rest", async (importOriginal) => ({ ...(await importOriginal<object>()), editSetupResponse: mocks.edit }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[discord-cartes] Postgres local absent : intégrations SKIPPÉES.");

const APP = "123456789012345678";
const GUILD = "223456789012345678";
const PLAYER = "323456789012345678";
const STRANGER = "423456789012345678";

describe.skipIf(!TEST_DATABASE_URL)("/cartes (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let handle: typeof import("./discord-cards-command").handleSignedCardsCommand;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    handle = (await import("./discord-cards-command")).handleSignedCardsCommand;
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.edit.mockResolvedValue({ ok: true });
    for (const [name, value] of Object.entries({
      DISCORD_CLIENT_ID: APP, DISCORD_CARTES_COMMAND_ENABLED: "true", TCG_ENABLED: "true", TCG_USAGES_ENABLED: "true",
      VERCEL_ENV: "", VERCEL_URL: "", VERCEL_PROJECT_PRODUCTION_URL: "", AUTH_URL: "",
    })) vi.stubEnv(name, value);
    await db.$executeRawUnsafe('TRUNCATE "CardInventory", "Card", "BoosterLedger", "BoosterBalance", "CommunityMemberStats", "Membership", "Community", "User" CASCADE');
    const community = await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE", discordGuildId: GUILD } });
    const user = await db.user.create({ data: { discordId: PLAYER, discordName: "Joueur" } });
    await db.user.create({ data: { discordId: STRANGER, discordName: "Inconnu" } });
    const ids = { communityId: community.id, userId: user.id };
    await db.membership.create({ data: { ...ids, status: "ACTIVE" } });
    await db.communityMemberStats.create({ data: { ...ids, xpBalance: 1_800 } });
    await db.boosterBalance.create({ data: { ...ids, count: 5 } });
    const card = (code: string, name: string, setCode: string, game: string) => db.card.create({ data: { code, name, rarity: "COMMON", setCode, metadata: { game } } });
    const owned = await card("a-1", "Possédée", "minecraft", "Minecraft");
    await card("a-2", "Secrète manquante", "minecraft", "Minecraft");
    await card("b-1", "Autre manquante", "portal", "Portal");
    await db.cardInventory.create({ data: { ...ids, cardId: owned.id, quantity: 3 } });
  }, 30_000);

  const body = (discordId = PLAYER, extra: object = {}) => ({ type: 2, id: "523456789012345678", application_id: APP, token: "jeton", guild_id: GUILD, member: { user: { id: discordId } }, data: { name: "cartes" }, ...extra });
  const now = () => String(Math.floor(Date.now() / 1000));
  async function answer(discordId = PLAYER) {
    const output = handle(body(discordId), now());
    expect(output.body).toEqual({ type: 5, data: { flags: 64 } }); // réponse privée
    await output.runCards!();
    return mocks.edit.mock.calls.at(-1)![0].content as string;
  }

  it("boosters et album du joueur : texte exact, une carte manquante reste un nombre", async () => {
    const text = await answer();
    expect(text.replace(/[\u00a0\u202f]/g, " ")).toBe([
      "🃏 **Tes cartes**",
      "",
      "**Boosters**",
      "• À ouvrir : **5**",
      "• Booster gratuit du jour : à gagner en jouant aujourd’hui",
      "• Achats restants aujourd’hui : 3 sur 3 (150 XP le booster, tu as 1 800 XP)",
      "",
      "**Album** : 1 sur 3 cartes (33 %)",
      "• Minecraft : 1 sur 2 (50 %)",
      "• et 1 autre jeu",
    ].join("\n"));
    expect(text).not.toMatch(/manquante/i);
    expect(await db.boosterOpening.count()).toBe(0);
    expect(await db.boosterBalance.findFirstOrThrow()).toMatchObject({ count: 5 });
  });

  it("album fermé : seulement les boosters", async () => {
    vi.stubEnv("TCG_USAGES_ENABLED", "");
    expect(await answer()).not.toContain("Album");
  });

  it("membre parti, inconnu ou autre serveur : même refus, sans aucun chiffre", async () => {
    const refusal = await answer(STRANGER);
    expect(refusal).toContain("pas encore membre");
    await db.membership.updateMany({ data: { status: "REMOVED" } });
    expect(await answer()).toBe(refusal);
  });

  it.each(["DISCORD_CARTES_COMMAND_ENABLED", "TCG_ENABLED"])("%s éteint : message d'attente, aucune lecture", (name) => {
    vi.stubEnv(name, "");
    const output = handle(body(), now());
    expect(output.runCards).toBeUndefined();
    expect(JSON.stringify(output.body)).toContain("pas encore ouvert");
  });

  it("refuse une demande périmée, d'une autre application, mal formée ou hors serveur", () => {
    expect(handle(body(), "1").status).toBe(400);
    expect(handle(body(), null).status).toBe(400);
    expect(handle(body(PLAYER, { application_id: "999999999999999999" }), now()).status).toBe(400);
    expect(handle(body(PLAYER, { data: { name: "autre" } }), now()).status).toBe(400);
    expect(handle(body(PLAYER, { guild_id: undefined }), now()).runCards).toBeUndefined();
  });
});
