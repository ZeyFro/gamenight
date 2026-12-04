import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { AccountBlobOps } from "@/lib/account-deletion";

/**
 * S10 — export et suppression de compte pour les tables personnelles ajoutées récemment : favoris Potes, candidatures à une soirée (avec
 * `refusalCount`), règles d'un tournoi créé, votes des Discord Activities, amitiés, rangs importés. PostgreSQL isolé (`TEST_DATABASE_URL`,
 * jamais Neon), aucun réseau (Blob injecté). Suite SKIPPÉE sans `TEST_DATABASE_URL` : l'exigence n'est alors PAS validée par cette exécution.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@vercel/blob", () => ({ del: vi.fn(), list: vi.fn(), head: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient: Client } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  return { prisma: new Client({ datasourceUrl: TEST_DATABASE_URL }) };
});
if (!TEST_DATABASE_URL) console.warn("[account-s10] TEST_DATABASE_URL absente : suite SKIPPÉE, S10 NON validé sur SQL réel.");

const TABLES = 'TRUNCATE "User", "Community", "Game", "AccountDeletionLog" CASCADE';

describe.skipIf(!TEST_DATABASE_URL)("S10 : export et suppression des tables personnelles récentes", () => {
  let db: PrismaClient;
  let deletion: typeof import("@/lib/account-deletion");
  let exporter: typeof import("@/lib/account-export");
  const ids: Record<string, string> = {};
  const blobOps: AccountBlobOps = {
    listPublicUrls: vi.fn().mockResolvedValue([]), deletePublic: vi.fn().mockResolvedValue(undefined), deletePrivate: vi.fn().mockResolvedValue(undefined),
  };

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as PrismaClient;
    deletion = await import("@/lib/account-deletion");
    exporter = await import("@/lib/account-export");
  });
  afterAll(async () => { await db?.$executeRawUnsafe(TABLES); await db?.$disconnect(); });

  beforeEach(async () => {
    await db.$executeRawUnsafe(TABLES);
    ids.community = (await db.community.create({ data: { slug: "s10", name: "Serveur S10", status: "ACTIVE", discordGuildId: "555555555555555555" } })).id;
    for (const name of ["alice", "bob", "carol"]) {
      ids[name] = (await db.user.create({ data: { discordId: `s10-${name}`, discordName: `S10${name}` } })).id;
      await db.membership.create({ data: { userId: ids[name], communityId: ids.community, role: name === "bob" ? "OWNER" : "MEMBER", status: "ACTIVE" } });
    }
    ids.game = (await db.game.create({ data: { name: "Jeu S10", source: "MANUAL", addedById: ids.bob } })).id;

    // Favoris Potes : dans les deux sens.
    await db.poteFavorite.create({ data: { ownerId: ids.alice, targetId: ids.bob } });
    await db.poteFavorite.create({ data: { ownerId: ids.carol, targetId: ids.alice } });
    // Candidature à une soirée de Bob, déjà refusée une fois.
    ids.session = (await db.session.create({ data: { date: new Date(Date.now() + 86_400_000), createdById: ids.bob, communityId: ids.community, visibility: "APPLICATION" } })).id;
    await db.sessionApplication.create({ data: { sessionId: ids.session, applicantId: ids.alice, status: "DECLINED", refusalCount: 1, decidedById: ids.bob, decidedAt: new Date() } });
    // Règles d'un tournoi créé par Alice.
    ids.tournament = (await db.tournament.create({ data: { name: "Tournoi S10", createdById: ids.alice, gameId: ids.game, maxPlayers: 4, communityId: ids.community, rules: "Règle maison S10 : pas de macros." } })).id;
    // Votes des Discord Activities.
    await db.discordActivityGameVote.create({ data: { instanceId: "instance-s10", communityId: ids.community, userId: ids.alice, gameId: ids.game } });
    await db.discordActivityGameVote.create({ data: { instanceId: "instance-s10", communityId: ids.community, userId: ids.bob, gameId: ids.game } });
    // Amitié et rang importé.
    await db.friendship.create({ data: { requesterId: ids.alice, addresseeId: ids.bob, pairKey: `${ids.alice}:${ids.bob}`, status: "ACCEPTED", respondedAt: new Date() } });
    await db.userGameRank.create({ data: { userId: ids.alice, gameCode: "lol", provider: "riot", rank: "Gold", division: "II", points: 42 } });
  });

  it("l'export d'Alice contient ses favoris, sa candidature avec refusalCount, son tournoi et ses règles, son vote Activity, son amitié et son rang", async () => {
    const data = await exporter.buildAccountExport(ids.alice);
    const donnees = data!.donnees;
    expect(donnees.PoteFavorite).toHaveLength(1);
    expect(donnees.SessionApplication).toEqual([expect.objectContaining({ refusalCount: 1, status: "DECLINED" })]);
    expect(donnees.Tournament).toEqual([expect.objectContaining({ id: ids.tournament, rules: "Règle maison S10 : pas de macros." })]);
    expect(donnees.DiscordActivityGameVote).toEqual([expect.objectContaining({ instanceId: "instance-s10", userId: ids.alice })]);
    expect(donnees.Friendship).toEqual([expect.objectContaining({ status: "ACCEPTED" })]);
    expect(donnees.UserGameRank).toEqual([expect.objectContaining({ gameCode: "lol", rank: "Gold", points: 42 })]);
  });

  it("l'export ne contient aucun identifiant d'un autre membre (ni via pairKey, ni via les favoris, ni via la décision)", async () => {
    const json = exporter.serializeAccountExport((await exporter.buildAccountExport(ids.alice))!);
    for (const other of [ids.bob, ids.carol]) expect(json).not.toContain(other);
    expect(json).not.toContain("pairKey");
    // Carol (qui a Alice en favori) n'a pas exporté ce choix pour Alice : la ligne n'apparaît qu'une fois, côté Alice.
    expect((await exporter.buildAccountExport(ids.alice))!.donnees.PoteFavorite).toHaveLength(1);
  });

  it("la suppression efface favoris (dans les deux sens), candidature, vote Activity, amitié et rang ; le tournoi reste sans lien identifiant", async () => {
    const result = await deletion.deleteAccount(ids.alice, { blobOps });
    expect(result.status).toBe("deleted");
    expect(await db.poteFavorite.count({ where: { OR: [{ ownerId: ids.alice }, { targetId: ids.alice }] } })).toBe(0);
    expect(await db.sessionApplication.count({ where: { applicantId: ids.alice } })).toBe(0);
    expect(await db.discordActivityGameVote.count({ where: { userId: ids.alice } })).toBe(0);
    expect(await db.friendship.count({ where: { OR: [{ requesterId: ids.alice }, { addresseeId: ids.alice }] } })).toBe(0);
    expect(await db.userGameRank.count({ where: { userId: ids.alice } })).toBe(0);
    // Le vote de Bob est intact.
    expect(await db.discordActivityGameVote.count({ where: { userId: ids.bob } })).toBe(1);
    // Contenu collectif conservé, auteur anonymisé (le compte devient « Ancien membre », sans identifiant Discord).
    const tournament = await db.tournament.findUnique({ where: { id: ids.tournament }, include: { createdBy: true } });
    expect(tournament?.createdBy.discordName).toBe("Ancien membre");
    expect(tournament?.createdBy.discordId.startsWith("deleted:")).toBe(true);
  });
});
