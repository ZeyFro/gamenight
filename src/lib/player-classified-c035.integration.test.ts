import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";

/**
 * C035 (partie GameNight, amendement 3 de Maxime) — critères de recherche « jeu » et « niveau » de bout en bout, par les
 * services réels et des comptes séparés : un joueur déclare son niveau sur un jeu (`setUserGameLevel`) puis publie une
 * annonce (`createPlayerListing`) ; un autre membre filtre `/joueurs` par jeu et par niveau (`listPlayerClassifieds`) et
 * la trouve, mais ne la trouve pas avec un niveau supérieur, un niveau exact différent ou un autre jeu.
 * PostgreSQL local (`TEST_DATABASE_URL`, jamais Neon) ; suite SKIPPÉE sinon.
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
if (!url) console.warn("[player-classified-c035.integration.test] TEST_DATABASE_URL absente : suite SKIPPÉE, C035 NON validé sur SQL réel.");

describe.skipIf(!url)("C035 — recherche de joueurs par jeu et niveau, de bout en bout (PostgreSQL)", () => {
  let db: import("@prisma/client").PrismaClient;
  const scope = "c035-" + randomUUID().slice(0, 8);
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
    vi.stubEnv("GAME_LEVELS_ENABLED", "true");
    // Dépendance connue (29/11) : le niveau de l'auteur n'est exposé aux autres membres que si PROFILE_VISIBILITY_ENABLED vaut
    // exactement « true » (`loadVisibleLevels`, game-level-filter.ts) ; c'est le cas en Production. Défaut signalé, non corrigé ici.
    vi.stubEnv("PROFILE_VISIBILITY_ENABLED", "true");
    await cleanup();
    ids.community = (await db.community.create({ data: { slug: scope + "-c", name: "C035", status: "ACTIVE", playerClassifiedsEnabled: true } })).id;
    for (const name of ["poster", "seeker"]) {
      ids[name] = (await db.user.create({ data: { discordId: scope + "-" + name, discordName: name, activeCommunityId: ids.community } })).id;
      await db.membership.create({ data: { userId: ids[name], communityId: ids.community, status: "ACTIVE", joinedAt: new Date("2026-01-01") } });
    }
    ids.game = (await db.game.create({ data: { name: scope + " Valheim", source: "MANUAL", addedById: ids.poster } })).id;
    ids.other = (await db.game.create({ data: { name: scope + " Apex", source: "MANUAL", addedById: ids.poster } })).id;
  });

  async function search(filters: Record<string, string>) {
    const { parsePlayerClassifiedFilters } = await import("./player-classified-filters");
    const { listPlayerClassifieds } = await import("./player-classifieds");
    const parsed = parsePlayerClassifiedFilters(filters);
    if (!parsed.success) throw new Error("filtres refusés : " + JSON.stringify(filters));
    const rows = await listPlayerClassifieds(ids.seeker, ids.community, new Date(), parsed.data);
    return rows.map(row => [row.createdBy.discordName, row.authorLevel]);
  }

  it("le niveau déclaré par l'auteur et son annonce sont trouvés par un autre membre avec le bon jeu et le bon niveau", async () => {
    const { setUserGameLevel } = await import("./game-levels");
    const { createPlayerListing } = await import("./player-listings");
    expect(await setUserGameLevel(ids.poster, ids.game, "CONFIRME")).toBe("saved");
    const created = await createPlayerListing({ userId: ids.poster, communityId: ids.community, gameId: ids.game, message: "Qui pour une expédition ?", now: new Date() });
    expect(created.status).toBe("created");

    // Jeu seul, puis jeu + niveau minimum égal ou inférieur : trouvée, avec le tag de niveau.
    expect(await search({ gameId: ids.game })).toEqual([["poster", "CONFIRME"]]);
    expect(await search({ gameId: ids.game, level: "CONFIRME" })).toEqual([["poster", "CONFIRME"]]);
    expect(await search({ gameId: ids.game, level: "DEBUTANT" })).toEqual([["poster", "CONFIRME"]]);
    expect(await search({ gameId: ids.game, level: "CONFIRME", levelMatch: "exact" })).toEqual([["poster", "CONFIRME"]]);

    // Autre niveau : introuvable (minimum supérieur, ou niveau exact différent) ; autre jeu : introuvable.
    expect(await search({ gameId: ids.game, level: "COMPETITIF" })).toEqual([]);
    expect(await search({ gameId: ids.game, level: "INTERMEDIAIRE", levelMatch: "exact" })).toEqual([]);
    expect(await search({ gameId: ids.other })).toEqual([]);
  });

  it("le niveau suit la dernière déclaration de l'auteur", async () => {
    const { setUserGameLevel } = await import("./game-levels");
    const { createPlayerListing } = await import("./player-listings");
    await setUserGameLevel(ids.poster, ids.game, "DEBUTANT");
    await createPlayerListing({ userId: ids.poster, communityId: ids.community, gameId: ids.game, message: "Partie détente", now: new Date() });
    expect(await search({ gameId: ids.game, level: "CONFIRME" })).toEqual([]);
    expect(await setUserGameLevel(ids.poster, ids.game, "COMPETITIF")).toBe("saved");
    expect(await search({ gameId: ids.game, level: "CONFIRME" })).toEqual([["poster", "COMPETITIF"]]);
  });
});
