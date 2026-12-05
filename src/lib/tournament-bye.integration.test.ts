import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Un joueur seul dans son match passe automatiquement au tour suivant (bye), jusqu'à la finale :
 * tournoi à 4 places lancé avec 2 ou 3 inscrits. Suite SKIPPÉE sans `TEST_DATABASE_URL`.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!process.env.TEST_DATABASE_URL) return { prisma: {} as unknown };
  return { prisma: new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL }) };
});

if (!TEST_DATABASE_URL) {
  console.warn("[tournament-bye.integration.test] TEST_DATABASE_URL absente : suite SKIPPÉE, byes non validés en base.");
}

describe.skipIf(!TEST_DATABASE_URL)("bye du bracket (Postgres)", () => {
  let db: import("@prisma/client").PrismaClient;
  let lib: typeof import("./tournaments");

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as import("@prisma/client").PrismaClient;
    lib = await import("./tournaments");
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe(
      `TRUNCATE "NotificationDelivery", "NotificationEvent", "TournamentMatch", "TournamentParticipant", "Tournament", "Game", "User" CASCADE`
    );
  });

  async function launch(count: number, maxPlayers: number) {
    const users = await Promise.all(
      Array.from({ length: count }, (_, i) => db.user.create({ data: { discordId: `bye-${i}`, discordName: `j${i}` } }))
    );
    const game = await db.game.create({ data: { name: "g", source: "MANUAL", addedById: users[0].id } });
    const t = await db.tournament.create({
      data: { name: "t", gameId: game.id, createdById: users[0].id, status: "REGISTRATION", maxPlayers, announceViaBot: false },
    });
    for (const u of users) await db.tournamentParticipant.create({ data: { tournamentId: t.id, userId: u.id } });
    await db.$transaction((tx) => lib.buildBracketInTransaction(tx, t.id));
    const matches = await db.tournamentMatch.findMany({ where: { tournamentId: t.id }, orderBy: [{ round: "asc" }, { position: "asc" }] });
    return { users, matches };
  }

  it("4 places, 2 inscrits : les deux demi-finales passent en bye, la finale est jouable", async () => {
    const { users, matches } = await launch(2, 4);
    const semis = matches.filter((m) => m.round === 1);
    const final = matches.find((m) => m.round === 2)!;
    for (const m of semis) {
      expect(m.winnerId).not.toBeNull();
      expect(m.completedAt).not.toBeNull();
    }
    expect([final.player1Id, final.player2Id].sort()).toEqual(users.map((u) => u.id).sort());
    expect(final.winnerId).toBeNull();
  });

  it("4 places, 3 inscrits : une demi-finale jouée, l'autre en bye", async () => {
    const { matches } = await launch(3, 4);
    const semis = matches.filter((m) => m.round === 1);
    const final = matches.find((m) => m.round === 2)!;
    const solo = semis.filter((m) => !(m.player1Id && m.player2Id));
    const played = semis.filter((m) => m.player1Id && m.player2Id);
    expect(solo).toHaveLength(1);
    expect(played).toHaveLength(1);
    expect(solo[0].winnerId).toBe(solo[0].player1Id ?? solo[0].player2Id);
    expect(played[0].winnerId).toBeNull();
    expect([final.player1Id, final.player2Id].filter(Boolean)).toEqual([solo[0].winnerId]);
  });

  it("cascade : le concurrent seul d'un match du 2e tour passe en bye jusqu'au 3e tour", async () => {
    const users = await Promise.all(["a", "b", "c"].map((n) => db.user.create({ data: { discordId: `casc-${n}`, discordName: n } })));
    const game = await db.game.create({ data: { name: "g", source: "MANUAL", addedById: users[0].id } });
    const t = await db.tournament.create({
      data: { name: "t", gameId: game.id, createdById: users[0].id, status: "IN_PROGRESS", maxPlayers: 8, announceViaBot: false },
    });
    const sizes: [number, number][] = [[1, 4], [2, 2], [3, 1]];
    for (const [round, count] of sizes) {
      for (let position = 0; position < count; position++) {
        const solo = round === 1 && position < 3;
        await db.tournamentMatch.create({ data: { tournamentId: t.id, round, position, player1Id: solo ? users[position].id : null } });
      }
    }
    await db.$transaction(async (tx) => {
      for (let position = 0; position < 3; position++) {
        await tx.tournamentMatch.update({
          where: { tournamentId_round_position: { tournamentId: t.id, round: 1, position } },
          data: { winnerId: users[position].id, completedAt: new Date() },
        });
        await lib.advanceWinner(tx, t.id, 1, position, users[position].id, 3, false);
      }
      await lib.resolveCascadingByes(tx, t.id, [1, 1, 1, 0], 3, false, false);
    });
    const get = (round: number, position: number) =>
      db.tournamentMatch.findUniqueOrThrow({ where: { tournamentId_round_position: { tournamentId: t.id, round, position } } });
    const r2a = await get(2, 0);
    const r2b = await get(2, 1);
    const final = await get(3, 0);
    expect([r2a.player1Id, r2a.player2Id]).toEqual([users[0].id, users[1].id]);
    expect(r2a.winnerId).toBeNull();
    expect(r2b.winnerId).toBe(users[2].id);
    expect(final.player2Id).toBe(users[2].id);
    expect(final.player1Id).toBeNull();
  });
});
