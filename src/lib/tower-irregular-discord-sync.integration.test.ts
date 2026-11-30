import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * C008 (relevé du 30/11/2026) : rôle « Irregular » donné dans Discord → grade Irregular sur le site, par le cron
 * `booster-sync`. PostgreSQL jetable (`TEST_DATABASE_URL`, 127.0.0.1), jamais Neon ; suite SKIPPÉE sans lui (à
 * signaler, jamais présentée comme passée). Aucun appel Discord réel : `fetch` est simulé et seules des
 * lectures (GET) sont acceptées.
 */
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (!["postgres:", "postgresql:"].includes(target.protocol) || target.hostname !== "127.0.0.1" || target.searchParams.has("host")) {
    throw new Error("PostgreSQL loopback isolé requis");
  }
}
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : {} };
});
vi.mock("@/lib/notification-executor-kick", () => ({ kickNotificationExecutor: vi.fn() }));
if (!url) console.warn("[tower-irregular-discord-sync.integration.test] TEST_DATABASE_URL absente : suite SKIPPÉE, C008 NON validé.");

const GUILD = "553900000000000001";
const IRREGULAR_ROLE = "700000000000000001";
const OTHER_ROLE = "700000000000000002";
const DISCORD = { melah: "100000000000000021", manual: "100000000000000022", owner: "100000000000000023" } as const;

describe.skipIf(!url)("C008 — grade Irregular synchronisé depuis Discord (PostgreSQL)", () => {
  let db: PrismaClient;
  let support: typeof import("./booster-support");
  let progress: typeof import("./tower-personal-progress");
  let irregular: typeof import("./tower-irregular");
  const ids: Record<string, string> = {};
  let communityId = "";
  /** Rôles Discord simulés par membre ; `null` = membre parti du serveur (404). */
  let discordRoles: Record<string, string[] | null> = {};
  let guildRoles: { id: string; name: string }[] = [];
  const methods: string[] = [];

  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    support = await import("./booster-support");
    progress = await import("./tower-personal-progress");
    irregular = await import("./tower-irregular");
  });
  // Base partagée : rien ne doit rester pour les suites suivantes (elles comptent le journal Irregular global).
  const reset = () => db.$executeRawUnsafe(`TRUNCATE "TowerIrregularGrant", "TowerIrregularLog", "BoosterSupport", "BoosterSupportSpace", "NotificationDelivery", "NotificationEvent", "Membership", "User", "Community" CASCADE`);
  afterAll(async () => {
    if (!db) return;
    await reset();
    await db.$disconnect();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  beforeEach(async () => {
    await reset();
    communityId = (await db.community.create({ data: { slug: "the-tower", name: "The Tower", status: "ACTIVE", discordGuildId: GUILD, towerChallengesEnabled: true } })).id;
    for (const [key, role] of [["melah", "MEMBER"], ["manual", "MEMBER"], ["owner", "OWNER"]] as const) {
      ids[key] = (await db.user.create({ data: { discordId: DISCORD[key], discordName: key } })).id;
      await db.membership.create({ data: { userId: ids[key], communityId, role, status: "ACTIVE", joinedAt: new Date() } });
    }
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_IRREGULAR_GRANTS_ENABLED", "true");
    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "true");
    vi.stubEnv("DISCORD_BOT_TOKEN", "faux-jeton-de-test");
    vi.stubEnv("TOWER_IRREGULAR_DISCORD_ROLE_ID", IRREGULAR_ROLE);
    discordRoles = { [DISCORD.melah]: [OTHER_ROLE, IRREGULAR_ROLE], [DISCORD.manual]: [OTHER_ROLE], [DISCORD.owner]: [] };
    guildRoles = [{ id: IRREGULAR_ROLE, name: "Irregular" }, { id: OTHER_ROLE, name: "Régulars" }];
    methods.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL, init?: RequestInit) => {
      methods.push(init?.method ?? "GET");
      const path = new URL(String(input)).pathname;
      if (path === `/api/v10/guilds/${GUILD}/roles`) {
        return json(200, guildRoles.map((role, position) => ({ ...role, position, permissions: "0", managed: false })));
      }
      const member = path.match(new RegExp(`^/api/v10/guilds/${GUILD}/members/(\\d+)$`));
      if (member) {
        const roles = discordRoles[member[1]];
        return roles === null || roles === undefined ? json(404, { message: "Unknown Member", code: 10007 }) : json(200, { roles, premium_since: null });
      }
      throw new Error(`Appel Discord inattendu : ${path}`);
    }));
  });

  const rankOf = async (key: string) => {
    const result = await progress.getTowerPersonalProgress({ viewerId: ids[key], memberId: ids[key], communityId });
    if (result.status !== "PROGRESS") throw new Error(`progression indisponible : ${result.status}`);
    return result.rank;
  };

  it("rôle Irregular présent dans Discord → Rang Irregular ; rôle retiré → retour au rang gagné ; grant manuel conservé", async () => {
    expect(await irregular.grantTowerIrregular(ids.owner, communityId, { userId: ids.manual })).toBe("granted");
    expect(await rankOf("melah")).toBe("Régulars");

    const first = await support.runBoosterSync();
    expect(first).toMatchObject({ checked: 3, irregularGranted: 1, irregularRevoked: 0 });
    expect(await rankOf("melah")).toBe("Irregular");
    expect(await rankOf("manual")).toBe("Irregular");
    expect(await rankOf("owner")).toBe("Régulars");
    expect(await db.towerIrregularGrant.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId: ids.melah } } }))
      .toMatchObject({ grantedById: null, revokedAt: null });

    // Second passage identique : aucun changement, aucun doublon de journal.
    expect(await support.runBoosterSync()).toMatchObject({ irregularGranted: 0, irregularRevoked: 0 });
    expect(await db.towerIrregularLog.count({ where: { userId: ids.melah } })).toBe(1);

    // Rôle retiré dans Discord : le grade Discord tombe, le grant manuel (sans rôle Discord) reste.
    discordRoles[DISCORD.melah] = [OTHER_ROLE];
    expect(await support.runBoosterSync()).toMatchObject({ irregularGranted: 0, irregularRevoked: 1 });
    expect(await rankOf("melah")).toBe("Régulars");
    expect(await rankOf("manual")).toBe("Irregular");
    expect(await db.towerIrregularGrant.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId: ids.manual } } }))
      .toMatchObject({ grantedById: ids.owner, revokedAt: null });

    expect(new Set(methods)).toEqual(new Set(["GET"]));
  });

  it("synchro d'un seul membre (connexion / palmarès) : même fonction, au plus une fois par 5 min, jamais d'erreur", async () => {
    let t = new Date("2026-11-30T12:00:00Z").getTime();
    const now = () => new Date(t);
    expect(await support.syncMemberIrregularNow({ userId: ids.melah }, { now })).toEqual(["granted"]);
    expect(await rankOf("melah")).toBe("Irregular");
    expect(await rankOf("manual")).toBe("Régulars");

    // Rôle retiré, mais dans la fenêtre de 5 min : rien n'est relu.
    discordRoles[DISCORD.melah] = [OTHER_ROLE];
    t += 60_000;
    expect(await support.syncMemberIrregularNow({ discordId: DISCORD.melah }, { now })).toEqual([]);
    expect(await rankOf("melah")).toBe("Irregular");
    t += 5 * 60_000;
    expect(await support.syncMemberIrregularNow({ discordId: DISCORD.melah }, { now })).toEqual(["revoked"]);
    expect(await rankOf("melah")).toBe("Régulars");

    // Interrupteur éteint ou erreur Discord : aucun effet, aucune exception.
    vi.stubEnv("DISCORD_BOOSTERS_ENABLED", "false");
    t += 10 * 60_000;
    expect(await support.syncMemberIrregularNow({ userId: ids.melah }, { now })).toEqual([]);
    expect(new Set(methods)).toEqual(new Set(["GET"]));
  });

  it("sans variable : repli sur le rôle nommé exactement « Irregular » ; membre parti du serveur = grade Discord retiré", async () => {
    vi.stubEnv("TOWER_IRREGULAR_DISCORD_ROLE_ID", "");
    await support.runBoosterSync();
    expect(await rankOf("melah")).toBe("Irregular");

    discordRoles[DISCORD.melah] = null;
    expect(await support.runBoosterSync()).toMatchObject({ irregularRevoked: 1 });
    expect(await db.towerIrregularGrant.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId: ids.melah } } }))
      .toMatchObject({ grantedById: null, revokedAt: expect.any(Date) });

    // Deux rôles homonymes : ambigu, aucune synchro.
    discordRoles[DISCORD.melah] = [IRREGULAR_ROLE];
    guildRoles = [...guildRoles, { id: "700000000000000003", name: "Irregular" }];
    expect(await support.runBoosterSync()).toMatchObject({ irregularGranted: 0, irregularRevoked: 0 });
    expect(new Set(methods)).toEqual(new Set(["GET"]));
  });
});
