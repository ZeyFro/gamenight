import type { PrismaClient } from "@prisma/client";
import type { ReactElement } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
// Le cadre importe la cloche et le chat, qui chargent Auth.js : inutile ici.
vi.mock("@/auth", () => ({ auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() }));
if (!TEST_DATABASE_URL) console.warn("[cadre V6] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("menu V6 et réglages du serveur (Postgres local)", () => {
  let db: PrismaClient;
  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma;
    await db.$executeRawUnsafe('TRUNCATE "Membership", "Community", "User" CASCADE');
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
  }, 60_000);
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => { await db?.$disconnect(); });

  it("« Factions » suit le réglage « familles » du serveur, pas seulement l'interrupteur (#1080)", async () => {
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "");
    const community = await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } });
    const user = await db.user.create({ data: { discordId: "cadre-1", discordName: "Joueuse" } });
    await db.membership.create({ data: { communityId: community.id, userId: user.id, status: "ACTIVE" } });
    const { V6Frame } = await import("./V6Frame");
    const factions = async () => {
      const shell = await V6Frame({ user: { ...user, xpLifetime: 0, xpBalance: 0 } as never, appearance: { mode: "dark", color: "#8b5cf6" }, whatsNewLatestAt: null, footer: null, children: null });
      return (shell as ReactElement<{ features: { factions: boolean } }>).props.features.factions;
    };

    vi.stubEnv("FACTION_WAR_ENABLED", "true");
    expect(await factions()).toBe(false); // réglage à faux par défaut
    await db.community.update({ where: { id: community.id }, data: { communityTeamsEnabled: true } });
    expect(await factions()).toBe(true);
    vi.stubEnv("FACTION_WAR_ENABLED", "");
    expect(await factions()).toBe(false);
  }, 30_000);
});
