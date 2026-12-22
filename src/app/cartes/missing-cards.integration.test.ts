import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardRarity, PrismaClient } from "@prisma/client";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const mocks = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), notFound: () => { throw new Error("NOT_FOUND"); }, redirect: () => { throw new Error("REDIRECT"); } }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[cartes manquantes] Postgres local absent : intégration SKIPPÉE.");

/** Tout texte passé en propriété, y compris aux composants client : c'est ce que Next écrit dans la page, même sans l'afficher. */
function propStrings(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string" || typeof node === "number") out.push(String(node));
  else if (Array.isArray(node)) node.forEach((item) => propStrings(item, out));
  else if (isValidElement(node)) Object.values((node as ReactElement<Record<string, unknown>>).props).forEach((value) => propStrings(value, out));
  else if (typeof node === "object" && node !== null) Object.values(node).forEach((value) => propStrings(value, out));
  return out;
}

describe.skipIf(!TEST_DATABASE_URL)("aucune identité de carte manquante dans les pages (Postgres local)", () => {
  let db: PrismaClient;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Membership", "Community", "User" CASCADE');
    for (const [name, value] of Object.entries({ COMMUNITY_ISOLATION_ENABLED: "true", COMMUNITY_PICKER_ENABLED: "", TCG_ENABLED: "true", TCG_USAGES_ENABLED: "true" })) vi.stubEnv(name, value);
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 30_000);

  const makeCard = (rarity: CardRarity, owned: boolean, exclusive = false) => {
    const n = ++serial;
    const tag = owned ? "possedee" : "secret";
    return db.card.create({ data: { code: `${tag}-code-${n}`, name: `${tag}-nom-${n}`, rarity, setCode: "jeu-a", active: true, metadata: {
      number: 700_000 + n, game: "Jeu A", image: `/cartes/jeu-a/${tag}-${n}.webp`, imageAlt: `${tag}-alt-${n}`, quote: `${tag}-citation-${n}`, ...(exclusive ? { exclusive: true } : {}),
    } } });
  };

  it("ni nom, ni image, ni code, ni identifiant, ni numéro ; les cartes possédées, elles, y sont", async () => {
    const community = await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } });
    const user = await db.user.create({ data: { discordId: "album-manquantes", discordName: "Joueur" } });
    await db.membership.create({ data: { communityId: community.id, userId: user.id, status: "ACTIVE" } });
    mocks.auth.mockResolvedValue({ user: { discordId: user.discordId, sessionCreatedAt: Date.now() } });
    const owned = await makeCard("COMMON", true);
    await db.cardInventory.create({ data: { communityId: community.id, userId: user.id, cardId: owned.id, quantity: 3 } });
    const missing = await Promise.all([makeCard("COMMON", false), makeCard("EPIC", false), makeCard("LEGENDARY", false, true)]);

    const { default: AlbumPage } = await import("./album/page");
    const { default: AlbumGamePage } = await import("./album/[jeu]/page");
    const { default: WorkshopPage } = await import("./atelier/page");
    const pages: [string, ReactNode][] = [
      ["album", await AlbumPage()],
      ["jeu", await AlbumGamePage({ params: Promise.resolve({ jeu: "jeu-a" }) })],
      ["atelier", await WorkshopPage()],
    ];
    for (const [name, page] of pages) {
      const sent = `${renderToString(page)}\n${propStrings(Children.toArray(page)).join("\n")}`;
      expect(sent, name).not.toContain("secret-");
      for (const card of missing) {
        expect(sent, name).not.toContain(card.id);
        expect(sent, name).not.toContain(String((card.metadata as { number: number }).number));
      }
      if (name !== "album") expect(sent, name).toContain(owned.name);
      expect(sent, name).toContain("exclusive");
    }
  });
});
