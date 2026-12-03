import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

/**
 * Plafond de 200 favoris sous concurrence. Le décompte et l'insertion étaient deux requêtes séparées : deux ajouts
 * simultanés au 200e favori lisaient tous les deux `199` et écrivaient chacun leur ligne, au-delà du plafond. Le test
 * reproduit exactement ce cas (6 ajouts lancés en parallèle à 199 favoris) sur un PostgreSQL jetable. Suite
 * entièrement SKIPPÉE sans `TEST_DATABASE_URL` (jamais Neon).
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
if (!url) console.warn("[pote-favorites-limit] TEST_DATABASE_URL absente : plafond des favoris NON validé sur SQL réel.");

describe.skipIf(!url)("Potes : plafond de 200 favoris sous concurrence (Postgres)", () => {
  let db: PrismaClient;
  let favorites: typeof import("./pote-favorites");

  const scope = "fav-" + randomUUID().slice(0, 8);
  const community = `${scope}-c`;
  const owner = `${scope}-me`;
  const target = (index: number) => `${scope}-t${index}`;
  const targets = Array.from({ length: 208 }, (_, index) => target(index));
  const everyone = () => [owner, ...targets];

  async function clean() {
    await db.poteFavorite.deleteMany({ where: { OR: [{ ownerId: owner }, { targetId: { in: targets } }] } });
    await db.membership.deleteMany({ where: { userId: { in: everyone() } } });
    await db.user.deleteMany({ where: { id: { in: everyone() } } });
    await db.community.deleteMany({ where: { id: community } });
  }

  const count = () => db.poteFavorite.count({ where: { ownerId: owner } });

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    favorites = await import("./pote-favorites");
  }, 120_000);

  afterAll(async () => {
    if (db) {
      await clean();
      await db.$disconnect();
    }
    vi.unstubAllEnvs();
  }, 120_000);

  beforeEach(async () => {
    vi.stubEnv("POTE_FAVORITES_ENABLED", "true");
    await clean();
    await db.community.create({ data: { id: community, slug: community, name: "Serveur", status: "ACTIVE" } });
    await db.user.createMany({ data: everyone().map((id) => ({ id, discordId: id, discordName: id })) });
    await db.membership.createMany({
      data: everyone().map((userId) => ({ userId, communityId: community, status: "ACTIVE" as const })),
    });
  }, 120_000);

  it("6 ajouts simultanés au 200e favori n'écrivent jamais une 201e ligne", async () => {
    await db.poteFavorite.createMany({
      data: targets.slice(0, 199).map((targetId) => ({ ownerId: owner, targetId })),
    });
    // Six cibles distinctes, une seule place restante : exactement un ajout doit aboutir.
    const results = await Promise.all(targets.slice(199, 205).map((targetId) => favorites.addPoteFavorite(owner, targetId)));
    expect(await count()).toBe(200);
    expect(results.filter((result) => result === "added")).toHaveLength(1);
    expect(results.filter((result) => result === "limit")).toHaveLength(5);
  }, 120_000);

  it("deux ajouts simultanés du même favori : une seule ligne, jamais deux réponses « added »", async () => {
    const [first, second] = await Promise.all([
      favorites.addPoteFavorite(owner, targets[0]),
      favorites.addPoteFavorite(owner, targets[0]),
    ]);
    expect([first, second].sort()).toEqual(["added", "already"]);
    expect(await count()).toBe(1);
  }, 120_000);

  it("un retrait libère une place : le favori suivant est accepté", async () => {
    await db.poteFavorite.createMany({
      data: targets.slice(0, 200).map((targetId) => ({ ownerId: owner, targetId })),
    });
    expect(await favorites.addPoteFavorite(owner, targets[200])).toBe("limit");
    expect(await favorites.removePoteFavorite(owner, targets[0])).toBe(true);
    expect(await favorites.addPoteFavorite(owner, targets[200])).toBe("added");
    expect(await count()).toBe(200);
  }, 120_000);
});
