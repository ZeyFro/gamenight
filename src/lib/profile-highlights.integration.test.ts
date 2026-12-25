import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[salle-trophees] Postgres local absent : intégrations SKIPPÉES.");

describe.skipIf(!TEST_DATABASE_URL)("salle des trophées et statut du moment (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let svc: typeof import("./profile-highlights");
  let communityId: string;
  let me: string;
  let friend: string;
  let outsider: string;
  let badges: string[];
  const now = new Date("2026-12-25T10:00:00Z");

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    svc = await import("./profile-highlights");
  });
  afterAll(async () => { await db?.$disconnect(); });
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(async () => {
    for (const [name, value] of Object.entries({ PROFILE_HIGHLIGHTS_ENABLED: "true", V6_ENABLED: "true", NEW_DESIGN_ENABLED: "true", COMMUNITY_ISOLATION_ENABLED: "true" })) vi.stubEnv(name, value);
    await db.$executeRawUnsafe('TRUNCATE "Community", "User", "Badge" CASCADE');
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    const otherId = (await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } })).id;
    me = await member("moi", communityId);
    friend = await member("pote", communityId);
    outsider = await member("ailleurs", otherId);
    badges = [];
    for (const name of ["First Blood", "GOAT", "Star", "Oracle"]) {
      const { id } = await db.badge.create({ data: { name, icon: "x", description: name, category: "PARTICIPATION", rarity: "COMMON", criteria: {}, modifiedById: me } });
      badges.push(id);
    }
    await db.userBadge.createMany({ data: badges.slice(0, 3).map((badgeId, i) => ({ communityId, userId: me, badgeId, unlockedAt: new Date(Date.UTC(2026, 11, 1 + i)) })) });
  }, 30_000);

  async function member(name: string, cid: string) {
    const { id } = await db.user.create({ data: { discordId: "salle-" + name, discordName: name } });
    await db.membership.create({ data: { communityId: cid, userId: id, status: "ACTIVE" } });
    return id;
  }

  it("éteint : aucune lecture ni écriture", async () => {
    await db.profileStatus.create({ data: { communityId, userId: me, text: "déjà là", expiresAt: new Date("2027-01-01") } });
    vi.stubEnv("PROFILE_HIGHLIGHTS_ENABLED", "");
    expect(await svc.readProfileStatus(me, me, now)).toBeNull();
    expect(await svc.loadTrophyRoom(me, me)).toBeNull();
    expect(await Promise.all([svc.saveProfileStatus(me, "x", "1j", now), svc.clearProfileStatus(me), svc.saveFeaturedBadges(me, badges.slice(0, 3))])).toEqual(["disabled", "disabled", "disabled"]);
    expect((await db.profileStatus.findMany()).map((r) => r.text)).toEqual(["déjà là"]);
    expect(await db.profileCustomization.count()).toBe(0);
  });

  it("statut : un seul par membre même envoyé deux fois à la fois, visible jusqu'à l'expiration, effaçable", async () => {
    expect(await Promise.all([svc.saveProfileStatus(me, "Premier", "4h", now), svc.saveProfileStatus(me, "Premier", "4h", now)])).toEqual(["saved", "saved"]);
    expect(await db.profileStatus.count()).toBe(1);
    expect(await svc.readProfileStatus(friend, me, now)).toEqual({ text: "Premier", expiresAt: new Date("2026-12-25T14:00:00Z") });
    expect(await svc.readProfileStatus(friend, me, new Date("2026-12-25T14:00:00Z"))).toBeNull();
    expect(await svc.saveProfileStatus(me, "exemple.fr", "4h", now)).toBe("link");
    expect((await svc.readProfileStatus(me, me, now))?.text).toBe("Premier");
    expect(await svc.clearProfileStatus(me)).toBe("cleared");
    expect(await svc.readProfileStatus(me, me, now)).toBeNull();
  });

  it("autre serveur, profil masqué, départ : ni statut ni trophées", async () => {
    await svc.saveProfileStatus(me, "Secret", "1j", now);
    expect(await svc.readProfileStatus(outsider, me, now)).toBeNull();
    expect(await svc.loadTrophyRoom(outsider, me)).toBeNull();

    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    await db.userProfileVisibility.create({ data: { userId: me, visibility: "HIDDEN" } });
    expect(await svc.readProfileStatus(friend, me, now)).toBeNull();
    expect(await svc.loadTrophyRoom(friend, me)).toBeNull();
    expect((await svc.readProfileStatus(me, me, now))?.text).toBe("Secret");

    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "");
    await db.membership.updateMany({ where: { userId: me }, data: { status: "REMOVED" } });
    expect(await svc.readProfileStatus(friend, me, now)).toBeNull();
    expect(await svc.saveProfileStatus(me, "x", "1j", now)).toBe("not_member");
  });

  it("vitrine : badges obtenus seulement, aucun ou 3 à 6 ; la salle les met devant, en français", async () => {
    expect(await svc.saveFeaturedBadges(me, badges.slice(0, 2))).toBe("too_few");
    expect(await svc.saveFeaturedBadges(me, [badges[0], badges[1], badges[3]])).toBe("invalid");
    expect(await svc.saveFeaturedBadges(me, [badges[0], badges[0], badges[1]])).toBe("invalid");
    expect(await svc.saveFeaturedBadges(friend, badges.slice(0, 3))).toBe("invalid");
    expect(await svc.saveFeaturedBadges(me, [badges[0], badges[1], "a\u0000"])).toBe("invalid");
    expect(await db.profileCustomization.count()).toBe(0);

    const chosen = badges.slice(0, 3);
    expect(await Promise.all([svc.saveFeaturedBadges(me, chosen), svc.saveFeaturedBadges(me, chosen)])).toEqual(["saved", "saved"]);
    const room = await svc.loadTrophyRoom(friend, me);
    expect(room?.badges.map((b) => [b.name, b.featured])).toEqual([["Première soirée", true], ["Légende", true], ["Étoile", true]]);
    expect(await svc.saveFeaturedBadges(me, [])).toBe("saved");
    expect((await svc.loadTrophyRoom(me, me))?.badges.map((b) => [b.name, b.featured])).toEqual([["Étoile", false], ["Légende", false], ["Première soirée", false]]);
  });

  it("récompenses de soirée regroupées avec leur nombre", async () => {
    const category = await db.superlativeCategory.create({ data: { icon: "c", name: "MVP", modifiedById: me } });
    await db.superlativeAward.createMany({ data: [1, 2].map(() => ({ communityId, categoryId: category.id, winnerUserId: me, voteCount: 1 })) });
    expect((await svc.loadTrophyRoom(me, me))?.awards).toEqual([{ id: category.id, icon: "c", name: "MVP", count: 2 }]);
    expect((await svc.loadTrophyRoom(friend, friend))).toEqual({ badges: [], awards: [] });
  });
});
