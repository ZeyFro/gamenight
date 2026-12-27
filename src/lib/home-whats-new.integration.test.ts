import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { toWallClock } from "./wallclock";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[home-whats-new.integration] TEST_DATABASE_URL absente — test ignoré.");

/**
 * Bloc d'accueil « Ça bouge sur The Tower » (retour Maxime du 16/12, point 3) : tri par date
 * décroissante, limite à 6, et aucune ligne non publique (soirée privée, projet fermé/archivé,
 * annonce expirée, équipe qui ne recrute pas) ne doit jamais y apparaître.
 */
describe.skipIf(!TEST_DATABASE_URL)("listWhatsNew : nouveautés publiques de l'accueil (Postgres)", () => {
  type Db = import("@prisma/client").PrismaClient;
  let db: Db;
  let listWhatsNew: typeof import("./home-whats-new").listWhatsNew;
  let communityId: string;
  let userId: string;
  const now = new Date();

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as Db;
    ({ listWhatsNew } = await import("./home-whats-new"));
  });
  afterAll(async () => { await db?.$disconnect(); vi.unstubAllEnvs(); });

  beforeEach(async () => {
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "true");
    vi.stubEnv("COMMUNITY_PICKER_ENABLED", "false");
    vi.stubEnv("PROJECT_ORGANIZER_ENABLED", "true");
    await db.$executeRawUnsafe('TRUNCATE "User", "Community" CASCADE');
    (await import("@/lib/default-community")).resetDefaultCommunityIdCache();
    communityId = (await db.community.create({
      data: {
        slug: "default", name: "default", status: "ACTIVE", discordGuildId: "g-default",
        playerClassifiedsEnabled: true, communityTeamsEnabled: true,
      },
    })).id;
    userId = (await db.user.create({ data: { discordId: "me", discordName: "Moi", activeCommunityId: communityId } })).id;
    await db.membership.create({ data: { userId, communityId, status: "ACTIVE" } });
  });

  it("ne liste que les soirées PUBLIQUES, jamais une soirée privée ou sur candidature", async () => {
    const pub = await db.session.create({ data: {
      date: new Date(now.getTime() + 3600_000), status: "VOTING", createdById: userId, communityId, visibility: "PUBLIC",
    } });
    await db.session.create({ data: {
      date: new Date(now.getTime() + 3600_000), status: "VOTING", createdById: userId, communityId, visibility: "PRIVATE",
    } });
    await db.session.create({ data: {
      date: new Date(now.getTime() + 3600_000), status: "VOTING", createdById: userId, communityId, visibility: "APPLICATION",
    } });
    const items = await listWhatsNew(userId, now);
    const sessionItems = items.filter((item) => item.type === "session");
    expect(sessionItems).toHaveLength(1);
    expect(sessionItems[0].id).toBe(pub.id);
  });

  it("ne liste que les projets OPEN, jamais un projet fermé ou archivé", async () => {
    const open = await db.project.create({ data: {
      communityId, organizerId: userId, name: "Projet ouvert", description: "d".repeat(10), endsAt: new Date(now.getTime() + 86_400_000), status: "OPEN",
    } });
    await db.project.create({ data: {
      communityId, organizerId: userId, name: "Projet clos", description: "d".repeat(10), endsAt: new Date(now.getTime() + 86_400_000), status: "CLOSED",
    } });
    await db.project.create({ data: {
      communityId, organizerId: userId, name: "Projet archivé", description: "d".repeat(10), endsAt: new Date(now.getTime() + 86_400_000), status: "ARCHIVED",
    } });
    const items = await listWhatsNew(userId, now);
    const projectItems = items.filter((item) => item.type === "project");
    expect(projectItems).toHaveLength(1);
    expect(projectItems[0].id).toBe(open.id);
  });

  it("ne liste que les équipes qui recrutent, jamais une équipe fermée au recrutement", async () => {
    const recruiting = await db.communityTeam.create({ data: {
      communityId, createdById: userId, name: "Recrute", description: "d".repeat(10), platform: "PC", maxMembers: 5, isRecruiting: true,
    } });
    await db.communityTeam.create({ data: {
      communityId, createdById: userId, name: "Ne recrute plus", description: "d".repeat(10), platform: "PC", maxMembers: 5, isRecruiting: false,
    } });
    const items = await listWhatsNew(userId, now);
    const teamItems = items.filter((item) => item.type === "team");
    expect(teamItems).toHaveLength(1);
    expect(teamItems[0].id).toBe(recruiting.id);
  });

  it("une annonce de recherche de joueurs expirée n'apparaît jamais", async () => {
    const game = await db.game.create({ data: { name: "Jeu", source: "MANUAL", addedById: userId } });
    const active = await db.playerClassified.create({ data: {
      communityId, createdById: userId, gameId: game.id, message: "Un message", createdAt: now, expiresAt: new Date(now.getTime() + 3600_000),
    } });
    await db.playerClassified.create({ data: {
      communityId, createdById: userId, gameId: game.id, message: "Un autre message", createdAt: now, expiresAt: new Date(now.getTime() - 3600_000),
    } });
    const items = await listWhatsNew(userId, now);
    const classifiedItems = items.filter((item) => item.type === "classified");
    expect(classifiedItems).toHaveLength(1);
    expect(classifiedItems[0].id).toBe(active.id);
  });

  it("une annonce (datée en heure murale) ne passe jamais devant une nouveauté publiée après elle", async () => {
    const game = await db.game.create({ data: { name: "Jeu", source: "MANUAL", addedById: userId } });
    const published = new Date(Math.floor(now.getTime() / 1000) * 1000 - 2 * 60_000);
    await db.playerClassified.create({ data: {
      communityId, createdById: userId, gameId: game.id, message: "Un message",
      createdAt: toWallClock(published), expiresAt: toWallClock(new Date(now.getTime() + 3600_000)),
    } });
    await db.project.create({ data: {
      communityId, organizerId: userId, name: "Projet", description: "d".repeat(10), endsAt: new Date(now.getTime() + 86_400_000), status: "OPEN",
      createdAt: new Date(now.getTime() - 60_000),
    } });
    const items = await listWhatsNew(userId, toWallClock(now));
    expect(items.map((item) => item.type)).toEqual(["project", "classified"]);
    expect(items[1].date.getTime()).toBe(published.getTime());
  });

  it("au plus 6 nouveautés, les plus récentes d'abord, tous types mélangés", async () => {
    for (let i = 0; i < 4; i++) {
      await db.session.create({ data: {
        date: new Date(now.getTime() + 3600_000), status: "VOTING", createdById: userId, communityId, visibility: "PUBLIC",
        createdAt: new Date(now.getTime() - (10 - i) * 60_000),
      } });
    }
    for (let i = 0; i < 4; i++) {
      await db.project.create({ data: {
        communityId, organizerId: userId, name: `Projet ${i}`, description: "d".repeat(10), endsAt: new Date(now.getTime() + 86_400_000), status: "OPEN",
        createdAt: new Date(now.getTime() - (5 - i) * 60_000),
      } });
    }
    const items = await listWhatsNew(userId, now);
    expect(items).toHaveLength(6);
    const dates = items.map((item) => item.date.getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
    // Les 6 plus récentes : les 4 projets (créés il y a 1 à 4 min) et les 2 soirées les plus récentes (il y a 6 et 7 min).
    expect(items.filter((item) => item.type === "project")).toHaveLength(4);
    expect(items.filter((item) => item.type === "session")).toHaveLength(2);
  });
});
