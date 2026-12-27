import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new Client({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[tcg-exclusive] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("cartes exclusives gagnées (T04, Postgres local)", () => {
  let db: PrismaClient;
  let svc: typeof import("./exclusive-unlocks");
  let communityId: string;
  let serial = 0;

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    svc = await import("./exclusive-unlocks");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Card", "Badge", "Membership", "Community", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    vi.stubEnv("TCG_ENABLED", "true");
    vi.stubEnv("CARD_EXCLUSIVE_UNLOCK_ENABLED", "true");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE", towerChallengesEnabled: true } })).id;
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    await db.card.create({ data: { code: "etage", name: "Étage", rarity: "EPIC", metadata: { exclusive: true } } });
    await db.card.create({ data: { code: "badge", name: "Badge", rarity: "RARE", metadata: { exclusive: true } } });
    await db.card.create({ data: { code: "libre", name: "Libre", rarity: "RARE", metadata: {} } });
  }, 30_000);
  afterEach(() => vi.unstubAllEnvs());

  const rules = { etage: { etages: 20 }, badge: { badge: "Exploit" }, libre: { etages: 1 }, absente: { etages: 1 } };
  async function member(floors: number, badge = false, status: "ACTIVE" | "REMOVED" = "ACTIVE") {
    const user = await db.user.create({ data: { discordId: `ex-${++serial}`, discordName: `J${serial}` } });
    await db.membership.create({ data: { communityId, userId: user.id, status } });
    await db.towerChallengeProgress.create({ data: { communityId, userId: user.id, floorsClimbed: floors } });
    if (badge) {
      const b = await db.badge.upsert({ where: { name: "Exploit" }, update: {}, create: { name: "Exploit", icon: "x", description: "x", category: "PARTICIPATION", rarity: "COMMON", criteria: {}, modifiedById: user.id } });
      await db.userBadge.create({ data: { communityId, userId: user.id, badgeId: b.id } });
    }
    return user.id;
  }
  const owned = async (userId: string) =>
    (await db.cardInventory.findMany({ where: { userId }, include: { card: true } })).map((row) => `${row.card.code}x${row.quantity}`).sort();

  it("donne la carte à l'étage atteint et au badge obtenu, jamais une carte non exclusive ni à un parti", async () => {
    const climber = await member(20);
    const winner = await member(0, true);
    const short = await member(19);
    const gone = await member(90, true, "REMOVED");
    expect(await svc.grantExclusiveCards(rules)).toEqual({ granted: 2, failed: 0 });
    expect(await owned(climber)).toEqual(["etagex1"]);
    expect(await owned(winner)).toEqual(["badgex1"]);
    expect(await owned(short)).toEqual([]);
    expect(await owned(gone)).toEqual([]);
  });

  it("une seule fois, même sur deux passes simultanées", async () => {
    const climber = await member(25, true);
    const results = await Promise.all([svc.grantExclusiveCards(rules), svc.grantExclusiveCards(rules)]);
    expect(results[0].granted + results[1].granted).toBe(2);
    expect(await svc.grantExclusiveCards(rules)).toEqual({ granted: 0, failed: 0 });
    expect(await owned(climber)).toEqual(["badgex1", "etagex1"]);
  });

  it.each([["CARD_EXCLUSIVE_UNLOCK_ENABLED"], ["TCG_ENABLED"]])("éteint (%s) : rien", async (name) => {
    vi.stubEnv(name, "");
    const climber = await member(25, true);
    expect(await svc.grantExclusiveCards(rules)).toEqual({ granted: 0, failed: 0 });
    expect(await owned(climber)).toEqual([]);
  });

  it("signale un badge qui n'existe pas (#1131)", async () => {
    const warn = vi.spyOn((await import("@/lib/logger")).logger, "warn");
    await member(0, true);
    await svc.grantExclusiveCards({ badge: { badge: "Exploi" } });
    expect(warn).toHaveBeenCalledWith("tcg-exclusive", "Badges inconnus.", { badges: "Exploi" });
    warn.mockClear();
    await svc.grantExclusiveCards({ badge: { badge: "Exploit" } });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("l'exemple du guide cite de vraies cartes et de vrais badges (#1131)", async () => {
    const example = JSON.parse(/```json\n([\s\S]*?)```/.exec(readFileSync("docs/CARTES_EXCLUSIVES.md", "utf8"))![1]);
    const codes = new Set((JSON.parse(readFileSync("data/cartes/minecraft.json", "utf8")) as { code: string }[]).map((card) => card.code));
    const seeds = readFileSync("src/lib/seed-badges.ts", "utf8");
    for (const [code, rule] of Object.entries(svc.exclusiveRulesSchema.parse(example))) {
      expect(codes).toContain(code);
      if ("badge" in rule) expect(seeds).toContain(`name: "${rule.badge}"`);
    }
  });

  it("un joueur en erreur ne bloque pas les autres (#1132)", async () => {
    const broken = await member(25);
    const others = [await member(25), await member(25)];
    await db.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION m3_boom() RETURNS trigger AS $$ BEGIN IF NEW."userId" = '${broken}' THEN RAISE EXCEPTION 'boom'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await db.$executeRawUnsafe('CREATE TRIGGER m3_boom BEFORE INSERT ON "CardInventory" FOR EACH ROW EXECUTE FUNCTION m3_boom()');
    try {
      expect(await svc.grantExclusiveCards({ etage: { etages: 20 } })).toEqual({ granted: 2, failed: 1 });
      for (const userId of others) expect(await owned(userId)).toEqual(["etagex1"]);
    } finally {
      await db.$executeRawUnsafe('DROP TRIGGER m3_boom ON "CardInventory"');
      await db.$executeRawUnsafe("DROP FUNCTION m3_boom()");
    }
    expect(await svc.grantExclusiveCards({ etage: { etages: 20 } })).toEqual({ granted: 1, failed: 0 });
  });

  it("s'arrête à l'échéance et reprend au passage suivant (#1132)", async () => {
    await member(25);
    expect(await svc.grantExclusiveCards({ etage: { etages: 20 } }, new Date(Date.now() - 1))).toEqual({ granted: 0, failed: 0 });
    expect(await svc.grantExclusiveCards({ etage: { etages: 20 } }, new Date(Date.now() + 60_000))).toEqual({ granted: 1, failed: 0 });
  });

  it("refuse un fichier de règles mal formé", async () => {
    await expect(svc.grantExclusiveCards({ etage: { etages: 0 } })).rejects.toThrow();
  });
});
