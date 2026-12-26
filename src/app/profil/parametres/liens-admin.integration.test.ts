import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const { currentUser } = vi.hoisted(() => ({ currentUser: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: currentUser }));
vi.mock("@/auth", () => ({ auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

/** Liens `/admin…` présents dans l'arbre renvoyé par la vue (sans rendre les composants clients). */
function adminLinks(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(adminLinks);
  const props = (node as { props?: { href?: unknown; children?: unknown } } | null)?.props;
  if (!props) return [];
  const own = typeof props.href === "string" && props.href.startsWith("/admin") ? [props.href] : [];
  return [...own, ...adminLinks(props.children)];
}

describe.skipIf(!TEST_DATABASE_URL)("/profil/parametres : liens vers /admin", () => {
  let db: import("@prisma/client").PrismaClient;
  beforeAll(async () => { db = (await import("@/lib/prisma")).prisma as typeof db; });
  beforeEach(async () => { await db.$executeRawUnsafe('TRUNCATE "User", "Game", "Community" CASCADE'); vi.stubEnv("ADMIN_DISCORD_IDS", "amorce"); });
  afterEach(() => { vi.unstubAllEnvs(); });
  afterAll(async () => { await db.$disconnect(); });

  it.each([
    ["un membre", "membre", "USER", 0],
    ["un administrateur en base", "chef", "ADMIN", 3],
    ["un administrateur de ADMIN_DISCORD_IDS", "amorce", "USER", 3],
  ] as const)("%s", async (_cas, discordId, role, count) => {
    currentUser.mockResolvedValue(await db.user.create({ data: { discordId, discordName: discordId, role } }));
    const { ParametresView } = await import("./parametres-view");
    expect(adminLinks(await ParametresView({ params: {}, group: "reglages" }))).toHaveLength(count);
  });
});
