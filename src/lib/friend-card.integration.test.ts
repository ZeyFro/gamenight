import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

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
if (!url) console.warn("[friend-card] TEST_DATABASE_URL absente : tests PostgreSQL SKIPPÉS, carte d'amitié NON validée sur SQL réel.");

describe.skipIf(!url)("Carte d'amitié (Postgres)", () => {
  let db: PrismaClient;
  let lib: typeof import("./friend-card");
  const scope = "duo-" + randomUUID();
  const id = (name: string) => scope + "-" + name;
  const names = ["me", "you", "stranger", "outsider", "hidden"];
  const community = scope + "-c1";
  const other = scope + "-c2";
  const users = { in: names.map(id) };

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    lib = await import("./friend-card");
  });
  async function clean() {
    await db.sessionResult.deleteMany({ where: { userId: users } });
    await db.friendship.deleteMany({ where: { OR: [{ requesterId: users }, { addresseeId: users }] } });
    await db.userProfileVisibility.deleteMany({ where: { userId: users } });
    await db.profileEntitlement.deleteMany({ where: { userId: users } });
    await db.membership.deleteMany({ where: { userId: users } });
    await db.user.deleteMany({ where: { id: users } });
    await db.community.deleteMany({ where: { id: { in: [community, other] } } });
  }
  afterAll(async () => { if (db) { await clean(); await db.$disconnect(); } vi.unstubAllEnvs(); });
  beforeEach(async () => {
    vi.stubEnv("FRIEND_CARD_ENABLED", "true");
    vi.stubEnv("POTES_FRIENDS_ENABLED", "true");
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    await clean();
    for (const c of [community, other]) await db.community.create({ data: { id: c, slug: c, name: c.slice(-2), status: "ACTIVE" } });
    await db.user.createMany({ data: names.map((name) => ({ id: id(name), discordId: id(name), discordName: name })) });
    for (const name of ["me", "you", "stranger", "hidden"]) await db.membership.create({ data: { userId: id(name), communityId: community, status: "ACTIVE" } });
    await db.membership.create({ data: { userId: id("outsider"), communityId: other, status: "ACTIVE" } });
    await db.userProfileVisibility.create({ data: { userId: id("hidden"), visibility: "HIDDEN" } });
    // « outsider » a aussi une ligne d'amitié acceptée : seul le serveur doit le bloquer.
    for (const name of ["you", "outsider", "hidden"]) {
      await db.friendship.create({ data: { requesterId: id("me"), addresseeId: id(name), pairKey: [id("me"), id(name)].sort().join(":"), status: "ACCEPTED", respondedAt: new Date("2026-01-02T10:00:00Z") } });
    }
  });

  /** Soirées effacées (sessionId nul) jouées ensemble, une par jour de janvier. */
  async function play(days: number, communityId: string = community, withFriend = "you") {
    const data = Array.from({ length: days }, (_, i) => ["me", withFriend].map((name) => ({ userId: id(name), communityId, gameId: "g", sessionDate: new Date(Date.UTC(2026, 0, i + 1, 20)), createdAt: new Date(Date.UTC(2026, 0, i + 2, 12)) }))).flat();
    await db.sessionResult.createMany({ data });
  }
  const keys = async (name: string) => (await db.profileEntitlement.findMany({ where: { userId: id(name) }, orderBy: { key: "asc" } })).map((row) => row.key);

  it("sans soirée : premier palier, rien d'attribué", async () => {
    expect(await lib.loadFriendCard(id("me"), id("you"))).toMatchObject({ evenings: 0, tierIndex: 0, lastDay: null, titles: true });
    expect(await db.profileEntitlement.count({ where: { userId: users } })).toBe(0);
  });

  it("attribue les titres aux deux, une seule fois, même en ouvertures simultanées", async () => {
    await play(10);
    const cards = await Promise.all([lib.loadFriendCard(id("me"), id("you")), lib.loadFriendCard(id("you"), id("me")), lib.loadFriendCard(id("me"), id("you"))]);
    for (const card of cards) expect(card).toMatchObject({ evenings: 10, tierIndex: 2, lastDay: "2026-01-10" });
    for (const name of ["me", "you"]) expect(await keys(name)).toEqual(["ptitle-duo-binome", "ptitle-duo-compagnons"]);
    expect((await db.profileEntitlement.findFirst({ where: { userId: id("me") } }))?.reason).toBe("carte d'amitié");
  });

  it("pas d'interblocage quand les deux ouvrent la carte en même temps (premiers titres)", async () => {
    await play(10);
    for (let i = 0; i < 100; i++) {
      await db.profileEntitlement.deleteMany({ where: { userId: users } });
      await Promise.all([lib.loadFriendCard(id("me"), id("you")), lib.loadFriendCard(id("you"), id("me"))]);
    }
    for (const name of ["me", "you"]) expect(await keys(name)).toEqual(["ptitle-duo-binome", "ptitle-duo-compagnons"]);
  }, 60_000);

  it.each([
    ["date future à la saisie", 0, (i: number) => new Date(Date.UTC(2026, 5, i + 1, 20)), () => new Date("2026-03-01T10:00:00Z")],
    ["saisies groupées le même jour", 1, (i: number) => new Date(Date.UTC(2026, 0, i + 1, 20)), () => new Date("2026-03-01T10:00:00Z")],
  ])("%s : %i soirée comptée, aucun titre", async (_label, evenings, sessionDate, createdAt) => {
    await db.sessionResult.createMany({
      data: Array.from({ length: 36 }, (_, i) => ["me", "you"].map((name) => ({ userId: id(name), communityId: community, gameId: "g", sessionDate: sessionDate(i), createdAt: createdAt() }))).flat(),
    });
    expect(await lib.loadFriendCard(id("me"), id("you"))).toMatchObject({ evenings, tierIndex: 0 });
    expect(await db.profileEntitlement.count({ where: { userId: users } })).toBe(0);
  });

  it("ne redonne pas un titre révoqué", async () => {
    await play(3);
    await lib.loadFriendCard(id("me"), id("you"));
    await db.profileEntitlement.updateMany({ where: { userId: id("me") }, data: { revokedAt: new Date("2026-02-01T00:00:00Z") } });
    await lib.loadFriendCard(id("me"), id("you"));
    expect(await db.profileEntitlement.count({ where: { userId: id("me"), revokedAt: null } })).toBe(0);
  });

  it("ne compte pas les soirées d'un autre serveur", async () => {
    await play(5, other);
    expect(await lib.loadFriendCard(id("me"), id("you"))).toMatchObject({ evenings: 0 });
    expect(await db.profileEntitlement.count({ where: { userId: users } })).toBe(0);
  });

  it.each(["stranger", "outsider", "hidden", "me"])("ne révèle et n'écrit rien pour « %s »", async (name) => {
    if (name !== "me") await play(10, community, name);
    expect(await lib.loadFriendCard(id("me"), id(name))).toBeNull();
    expect(await db.profileEntitlement.count({ where: { userId: users } })).toBe(0);
  });

  it.each(["FRIEND_CARD_ENABLED", "POTES_FRIENDS_ENABLED"])("%s éteint : rien", async (flag) => {
    await play(10);
    vi.stubEnv(flag, "false");
    expect(await lib.loadFriendCard(id("me"), id("you"))).toBeNull();
    expect(await db.profileEntitlement.count({ where: { userId: users } })).toBe(0);
  });

  it("lecture seule : la carte se lit, aucun titre n'est écrit", async () => {
    await play(10);
    vi.stubEnv("READ_ONLY_MODE", "true");
    expect(await lib.loadFriendCard(id("me"), id("you"))).toMatchObject({ tierIndex: 2 });
    expect(await db.profileEntitlement.count({ where: { userId: users } })).toBe(0);
  });

  it("personnalisation éteinte : la carte évolue mais aucun titre n'est donné", async () => {
    vi.stubEnv("PROFILE_CUSTOMIZATION_ENABLED", "false");
    await play(10);
    expect(await lib.loadFriendCard(id("me"), id("you"))).toMatchObject({ tierIndex: 2, titles: false });
    expect(await db.profileEntitlement.count({ where: { userId: users } })).toBe(0);
  });
});
