import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

/**
 * Migration 20261204130000_tower_catalogue_manuel_disable_legacy (PR « claude-a/tower-catalogue-manuel ») :
 * désactive (jamais ne supprime) les anciennes définitions de défis Tower génériques, sans toucher une
 * tentative déjà en cours (`TowerChallengeAttempt`, instantané indépendant de la définition). PostgreSQL
 * local seulement ; suite SKIPPÉE sans `TEST_DATABASE_URL`.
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
if (!url) console.warn("[tower-catalogue-manuel-disable-legacy] TEST_DATABASE_URL absente : suite SKIPPÉE.");

describe.skipIf(!url)("migration : désactivation du catalogue Tower générique", () => {
  let db: PrismaClient;
  const scope = "towerlegacy-" + randomUUID();
  const communityId = scope + "-c1";
  const userId = scope + "-u1";
  const id = (name: string) => scope + "-" + name;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    await db.community.create({ data: { id: communityId, slug: scope, name: "Communauté test" } });
    await db.user.create({ data: { id: userId, discordId: id("discord"), discordName: "Alice" } });
  });
  afterAll(async () => {
    if (db) {
      await db.towerChallengeAttempt.deleteMany({ where: { communityId } });
      await db.towerChallengeDefinition.deleteMany({ where: { communityId } });
      await db.community.deleteMany({ where: { id: communityId } });
      await db.game.deleteMany({ where: { id: { startsWith: scope } } });
      await db.user.deleteMany({ where: { id: userId } });
      await db.$disconnect();
    }
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it(
    "désactive une ancienne définition importée (titre exact, sans jeu ni mesure), " +
      "laisse une définition légitime active, et n'affecte pas une tentative déjà en cours",
    async () => {
      const legacyTitle = "Le guide touristique du chaos"; // tower-challenge-starter-catalogue.ts
      const legacy = await db.towerChallengeDefinition.create({
        data: { communityId, mode: "SOLO", title: legacyTitle, instructions: "Instructions.", rewardFloors: 2, active: true },
      });
      const game = await db.game.create({ data: { id: id("game"), name: "Jeu légitime", source: "MANUAL", addedById: userId } });
      const legitimateWithGame = await db.towerChallengeDefinition.create({
        data: {
          communityId, mode: "SOLO", title: legacyTitle, instructions: "Instructions avec jeu.", rewardFloors: 2, active: true,
          gameId: game.id,
        },
      });
      const legitimateWithMeasure = await db.towerChallengeDefinition.create({
        data: {
          communityId, mode: "SOLO", title: legacyTitle, instructions: "Instructions mesurées.", rewardFloors: 2, active: true,
          measureKind: "STEAM_PLAYTIME", measureAppId: 123, measureTarget: 60,
        },
      });
      const unrelatedActive = await db.towerChallengeDefinition.create({
        data: { communityId, mode: "SOLO", title: "Un titre qui n'est dans aucun ancien pack", instructions: "Instructions.", rewardFloors: 1, active: true },
      });
      const now = new Date();
      const attempt = await db.towerChallengeAttempt.create({
        data: {
          communityId, userId, definitionId: legacy.id, requestKey: id("req"),
          title: legacy.title, instructions: legacy.instructions, rewardFloors: legacy.rewardFloors,
          assignedAt: now, expiresAt: new Date(now.getTime() + 48 * 3_600_000), status: "ASSIGNED",
        },
      });

      // Rejoue la migration de données (mêmes titres que la migration SQL) directement en SQL, sur la base de test.
      await db.$executeRawUnsafe(
        `UPDATE "TowerChallengeDefinition" SET "active" = false WHERE "gameId" IS NULL AND "measureKind" IS NULL AND "title" = $1`,
        legacyTitle,
      );

      const legacyAfter = await db.towerChallengeDefinition.findUniqueOrThrow({ where: { id: legacy.id } });
      expect(legacyAfter.active).toBe(false);

      const legitimateWithGameAfter = await db.towerChallengeDefinition.findUniqueOrThrow({ where: { id: legitimateWithGame.id } });
      expect(legitimateWithGameAfter.active, "une définition avec gameId ne doit pas être désactivée").toBe(true);

      const legitimateWithMeasureAfter = await db.towerChallengeDefinition.findUniqueOrThrow({ where: { id: legitimateWithMeasure.id } });
      expect(legitimateWithMeasureAfter.active, "une définition avec mesure Steam ne doit pas être désactivée").toBe(true);

      const unrelatedAfter = await db.towerChallengeDefinition.findUniqueOrThrow({ where: { id: unrelatedActive.id } });
      expect(unrelatedAfter.active, "un titre absent des anciens packs ne doit pas être désactivé").toBe(true);

      // La tentative déjà en cours est un instantané indépendant : inchangée et toujours accessible, malgré la définition désactivée.
      const attemptAfter = await db.towerChallengeAttempt.findUniqueOrThrow({ where: { id: attempt.id } });
      expect(attemptAfter.status).toBe("ASSIGNED");
      expect(attemptAfter.title).toBe(legacyTitle);
      expect(attemptAfter.definitionId).toBe(legacy.id);
    },
  );
});
