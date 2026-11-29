import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";

/**
 * C039 (partie GameNight, amendement 3 de Maxime) — un joueur masque son profil (`setProfileVisibility`) : un autre membre
 * ne le trouve plus dans la recherche par pseudo (`searchMembersByName`), ne voit plus ses annonces (`listPlayerClassifieds`)
 * ni sa disponibilité dans « Qui joue ce soir ? » (`getTonightBoard`). Témoin : un troisième membre visible reste trouvé ;
 * l'auteur masqué voit toujours ses propres annonces. Comptes séparés, PostgreSQL local (`TEST_DATABASE_URL`, jamais Neon).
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
if (!url) console.warn("[profile-visibility-c039.integration.test] TEST_DATABASE_URL absente : suite SKIPPÉE, C039 NON validé sur SQL réel.");

describe.skipIf(!url)("C039 — profil masqué invisible à la découverte, de bout en bout (PostgreSQL)", () => {
  let db: import("@prisma/client").PrismaClient;
  const scope = "c039-" + randomUUID().slice(0, 8);
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
  });
  async function cleanup() {
    await db.community.deleteMany({ where: { slug: { startsWith: scope } } });
    await db.game.deleteMany({ where: { name: { startsWith: scope } } });
    await db.user.deleteMany({ where: { discordId: { startsWith: scope } } });
  }
  afterAll(async () => {
    if (db) { await cleanup(); await db.$disconnect(); }
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    vi.stubEnv("POTES_FRIENDS_ENABLED", "true");
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    await cleanup();
    ids.community = (await db.community.create({ data: { slug: scope + "-c", name: "C039", status: "ACTIVE", playerClassifiedsEnabled: true } })).id;
    // hider masque son profil ; seeker cherche ; witness reste visible (témoin).
    for (const name of ["hider", "seeker", "witness"]) {
      ids[name] = (await db.user.create({ data: { discordId: scope + "-" + name, discordName: scope + "-" + name, activeCommunityId: ids.community } })).id;
      await db.membership.create({ data: { userId: ids[name], communityId: ids.community, status: "ACTIVE", joinedAt: new Date("2026-01-01") } });
    }
    ids.game = (await db.game.create({ data: { name: scope + " Deadlock", source: "MANUAL", addedById: ids.seeker } })).id;
  });

  async function publishAll(now: Date) {
    const { createPlayerListing } = await import("./player-listings");
    const { replaceTonightClassifieds } = await import("./tonight-write");
    const { TONIGHT_MESSAGE_PREFIX } = await import("./tonight-rules");
    for (const name of ["hider", "witness"]) {
      expect((await createPlayerListing({ userId: ids[name], communityId: ids.community, gameId: ids.game, message: "Partie classée ?", now })).status).toBe("created");
      await replaceTonightClassifieds({
        userId: ids[name], communityId: ids.community, gameIds: [ids.game], message: TONIGHT_MESSAGE_PREFIX + " " + name,
        createdAt: now, expiresAt: new Date(now.getTime() + 3 * 3_600_000),
      });
    }
  }

  async function seen(viewer: string, now: Date) {
    const { searchMembersByName } = await import("./friends");
    const { listPlayerClassifieds } = await import("./player-classifieds");
    const { getTonightBoard } = await import("./tonight");
    const search = (await searchMembersByName(ids[viewer], scope)).map(hit => hit.id);
    const listings = [...new Set((await listPlayerClassifieds(ids[viewer], ids.community, now)).map(row => row.createdBy.id))];
    const tonight = (await getTonightBoard(ids[viewer], ids.community, now)).players.flatMap(group => group.players.map(player => player.id));
    const name = (id: string) => Object.keys(ids).find(key => ids[key] === id);
    return { search: search.map(name).sort(), listings: listings.map(name).sort(), tonight: tonight.map(name).sort() };
  }

  it("avant masquage : visible partout ; après masquage : introuvable pour les autres, le témoin reste visible", async () => {
    const { setProfileVisibility } = await import("./profile-visibility");
    const now = new Date();
    await publishAll(now);
    expect(await seen("seeker", now)).toEqual({ search: ["hider", "witness"], listings: ["hider", "witness"], tonight: ["hider", "witness"] });

    expect(await setProfileVisibility(ids.hider, "HIDDEN")).toBe("saved");
    expect(await seen("seeker", now)).toEqual({ search: ["witness"], listings: ["witness"], tonight: ["witness"] });
    // Un autre membre (le témoin) ne le voit pas davantage ; l'auteur masqué garde la vue de ses propres annonces.
    expect((await seen("witness", now)).listings).toEqual(["witness"]);
    expect((await seen("hider", now)).listings).toEqual(["hider", "witness"]);

    // Réafficher son profil le rend de nouveau trouvable.
    expect(await setProfileVisibility(ids.hider, "COMMUNITY")).toBe("saved");
    expect(await seen("seeker", now)).toEqual({ search: ["hider", "witness"], listings: ["hider", "witness"], tonight: ["hider", "witness"] });
  });
});
