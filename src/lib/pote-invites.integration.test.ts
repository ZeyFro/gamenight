import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

/**
 * Invitation directe depuis Potes : un membre du serveur n'a PAS besoin de devenir ami GameNight pour recevoir une
 * invitation, et un favori ne donne JAMAIS accès à une soirée privée. PostgreSQL jetable uniquement.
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
if (!url) console.warn("[pote-invites] TEST_DATABASE_URL absente : invitations directes NON validées sur SQL réel.");

describe.skipIf(!url)("Potes : invitations directes (Postgres)", () => {
  let db: PrismaClient;
  let invites: typeof import("./pote-invites");
  let favorites: typeof import("./pote-favorites");
  let access: typeof import("./session-access");

  const scope = "invite-" + randomUUID();
  const id = (name: string) => `${scope}-${name}`;
  const community = `${scope}-c1`;
  const otherCommunity = `${scope}-c2`;
  const names = ["creator", "guest", "third", "outsider", "other"];

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    invites = await import("./pote-invites");
    favorites = await import("./pote-favorites");
    access = await import("./session-access");
  });

  async function clean() {
    await db.session.deleteMany({ where: { createdById: { startsWith: scope } } });
    await db.poteFavorite.deleteMany({ where: { OR: [{ ownerId: { startsWith: scope } }, { targetId: { startsWith: scope } }] } });
    await db.friendship.deleteMany({ where: { OR: [{ requesterId: { startsWith: scope } }, { addresseeId: { startsWith: scope } }] } });
    await db.membership.deleteMany({ where: { userId: { startsWith: scope } } });
    await db.user.deleteMany({ where: { id: { startsWith: scope } } });
    await db.community.deleteMany({ where: { id: { in: [community, otherCommunity] } } });
  }

  afterAll(async () => {
    if (db) { await clean(); await db.$disconnect(); }
    vi.unstubAllEnvs();
  }, 30_000);

  beforeEach(async () => {
    vi.stubEnv("POTES_FRIENDS_ENABLED", "true");
    vi.stubEnv("POTE_FAVORITES_ENABLED", "true");
    vi.stubEnv("SESSION_VISIBILITY_ENABLED", "true");
    await clean();
    await db.community.create({ data: { id: community, slug: community, name: "Serveur 1", status: "ACTIVE" } });
    await db.community.create({ data: { id: otherCommunity, slug: otherCommunity, name: "Serveur 2", status: "ACTIVE" } });
    await db.user.createMany({ data: names.map((name) => ({ id: id(name), discordId: id(name), discordName: name })) });
    for (const name of ["creator", "guest", "third", "other"]) {
      await db.membership.create({ data: { userId: id(name), communityId: community, status: "ACTIVE" } });
    }
    await db.membership.create({ data: { userId: id("outsider"), communityId: otherCommunity, status: "ACTIVE" } });
  }, 30_000);

  async function makeSession(creator: string, overrides: Record<string, unknown> = {}) {
    return db.session.create({
      data: {
        date: new Date(Date.now() + 24 * 60 * 60 * 1000),
        createdById: id(creator),
        communityId: community,
        status: "SCHEDULED",
        announceViaBot: false,
        ...overrides,
      },
    });
  }

  it("invite un membre du serveur sans amitié GameNight, et lui ouvre l'accès à la soirée", async () => {
    const session = await makeSession("creator");
    expect(await invites.quickInvitePote(id("creator"), session.id, id("guest"))).toBe("invited");
    const invite = await db.sessionInvite.findUniqueOrThrow({ where: { sessionId_userId: { sessionId: session.id, userId: id("guest") } } });
    expect(invite.status).toBe("ACTIVE");
    // Aucune amitié n'a été créée pour autant.
    expect(await db.friendship.count({ where: { OR: [{ requesterId: id("creator") }, { addresseeId: id("creator") }] } })).toBe(0);
    expect(await access.canAccessSession(id("guest"), session.id)).toBe(true);
  });

  it("seul le créateur (ou le coorganisateur) invite : un invité actif ne peut pas inviter un troisième", async () => {
    const session = await makeSession("creator");
    await invites.quickInvitePote(id("creator"), session.id, id("guest"));
    expect(await invites.quickInvitePote(id("guest"), session.id, id("third"))).toBe("not_allowed");
    expect(await db.sessionInvite.count({ where: { sessionId: session.id, userId: id("third") } })).toBe(0);
    expect(await invites.quickInvitePote(id("third"), session.id, id("guest"))).toBe("not_allowed");
  });

  it("un favori ne donne AUCUN accès à une soirée privée non autorisée", async () => {
    const session = await makeSession("other", { visibility: "PRIVATE" });
    await favorites.addPoteFavorite(id("creator"), id("other"));
    expect(await access.canAccessSession(id("creator"), session.id)).toBe(false);
    expect(await invites.quickInvitePote(id("creator"), session.id, id("guest"))).toBe("not_allowed");
  });

  it("refuse un invité d'une autre communauté et une soirée qui ne m'appartient pas", async () => {
    const session = await makeSession("creator");
    expect(await invites.quickInvitePote(id("creator"), session.id, id("outsider"))).toBe("not_found");
    expect(await invites.quickInvitePote(id("creator"), "inexistante", id("guest"))).toBe("not_allowed");
    expect(await invites.quickInvitePote(id("creator"), session.id, id("creator"))).toBe("not_allowed");
  });

  it("liste mes seules soirées à venir que je peux gérer, pour le sélecteur d'invitation", async () => {
    const mine = await makeSession("creator", { name: "Soirée test" });
    await makeSession("other");
    const past = await makeSession("creator", { date: new Date(Date.now() - 60_000) });
    const list = await invites.listQuickInviteSessions(id("creator"));
    expect(list.map((row) => row.id)).toEqual([mine.id]);
    expect(list.some((row) => row.id === past.id)).toBe(false);
  });

  it("interrupteur Potes éteint : aucune invitation directe, aucune liste", async () => {
    const session = await makeSession("creator");
    vi.stubEnv("POTES_FRIENDS_ENABLED", "false");
    expect(await invites.quickInvitePote(id("creator"), session.id, id("guest"))).toBe("disabled");
    expect(await invites.listQuickInviteSessions(id("creator"))).toEqual([]);
    expect(await db.sessionInvite.count({ where: { sessionId: session.id } })).toBe(0);
  });
});
