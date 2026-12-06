import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});

if (!TEST_DATABASE_URL) console.warn("[quorum-votants] Postgres local absent : intégrations SKIPPÉES.");

// Recette du 04/12 (« Rob Run ») : des votants sans le jeu en bibliothèque comptent comme joueurs.
describe.skipIf(!TEST_DATABASE_URL)("quorum de jeu : propriétaires UNION votants (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let sessionsLib: typeof import("./sessions");
  let availLib: typeof import("./proposal-availability");
  let serial = 0;
  let communityId: string;
  const sessionDate = () => new Date(Date.now() + 3 * 24 * 3600 * 1000);

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as typeof db;
    sessionsLib = await import("./sessions");
    availLib = await import("./proposal-availability");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Membership", "Community", "UserGame", "Game", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    const community = await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } });
    communityId = community.id;
  }, 30_000);

  const makeUser = async (name: string) => {
    const u = await db.user.create({ data: { discordId: `quorum-${++serial}`, discordName: name } });
    await db.membership.create({ data: { communityId, userId: u.id, status: "ACTIVE" } });
    return u;
  };

  async function setup(opts: { minPlayers?: number; guests?: number } = {}) {
    const creator = await makeUser("Créateur");
    const guests = [];
    for (let i = 0; i < (opts.guests ?? 3); i++) guests.push(await makeUser(`Invité ${i + 1}`));
    const game = await db.game.create({
      data: { name: "Rob Run", source: "MANUAL", addedById: creator.id, minPlayers: opts.minPlayers ?? 3, maxPlayers: 6 },
    });
    const session = await db.session.create({
      data: {
        date: sessionDate(), createdById: creator.id, communityId, visibility: "PRIVATE",
        status: "VOTING", announceViaBot: true,
        invites: { create: guests.map((g) => ({ userId: g.id, invitedById: creator.id, status: "ACTIVE" as const })) },
      },
    });
    const proposal = await db.proposal.create({ data: { sessionId: session.id, gameId: game.id, proposedById: creator.id } });
    const vote = (userId: string) => db.vote.create({ data: { proposalId: proposal.id, userId } });
    return { creator, guests, game, session, proposal, vote };
  }

  const availability = async (s: Awaited<ReturnType<typeof setup>>) => {
    const map = await availLib.getProposalAvailability(s.session.date, [s.game], communityId, s.session.id);
    return map.get(s.game.id)!;
  };

  it("3 votants sans le jeu : quorum atteint, la soirée n'est PAS annulée", async () => {
    const s = await setup();
    for (const g of s.guests) await s.vote(g.id);
    const a = await availability(s);
    expect(a.jouable).toBe(true);
    expect(availLib.describeMissingPlayers(a.missing)).toBeNull();
    await sessionsLib.closeSession(s.session.id);
    const stored = await db.session.findUniqueOrThrow({ where: { id: s.session.id } });
    expect(stored.status).not.toBe("CANCELLED");
    expect(stored.decidedGameId).toBe(s.game.id);
  });

  it("2 votants + 1 propriétaire qui n'a pas voté : quorum atteint", async () => {
    const s = await setup();
    await s.vote(s.guests[0].id);
    await s.vote(s.guests[1].id);
    await db.userGame.create({ data: { userId: s.guests[2].id, gameId: s.game.id, owned: true } });
    await db.availabilityOverride.create({ data: { userId: s.guests[2].id, date: s.session.date, available: true } });
    expect((await availability(s)).jouable).toBe(true);
  });

  it("un votant révoqué (a quitté) n'est pas compté", async () => {
    const s = await setup();
    for (const g of s.guests) await s.vote(g.id);
    await db.sessionInvite.updateMany({ where: { sessionId: s.session.id, userId: s.guests[2].id }, data: { status: "REVOKED" } });
    const a = await availability(s);
    expect(a.availableOwners.map((u) => u.id).sort()).toEqual([s.guests[0].id, s.guests[1].id].sort());
    expect(a.jouable).toBe(false);
  });

  it("un propriétaire qui a aussi voté n'est compté qu'une fois", async () => {
    const s = await setup({ minPlayers: 3 });
    await db.userGame.create({ data: { userId: s.guests[0].id, gameId: s.game.id, owned: true } });
    await s.vote(s.guests[0].id);
    await s.vote(s.guests[1].id);
    const a = await availability(s);
    expect(a.availableOwners).toHaveLength(2);
    expect(a.jouable).toBe(false);
  });

  it("un vote d'une AUTRE soirée n'est pas compté", async () => {
    const s = await setup();
    await s.vote(s.guests[0].id);
    const other = await db.session.create({
      data: { date: sessionDate(), createdById: s.creator.id, communityId, visibility: "PRIVATE", status: "VOTING" },
    });
    const otherProposal = await db.proposal.create({ data: { sessionId: other.id, gameId: s.game.id, proposedById: s.creator.id } });
    for (const g of s.guests.slice(1)) await db.vote.create({ data: { proposalId: otherProposal.id, userId: g.id } });
    const a = await availability(s);
    expect(a.availableOwners.map((u) => u.id)).toEqual([s.guests[0].id]);
  });

  it("pas assez de personnes : annulée, motif juste", async () => {
    const s = await setup();
    await s.vote(s.guests[0].id);
    await s.vote(s.guests[1].id);
    const a = await availability(s);
    expect(a.jouable).toBe(false);
    await sessionsLib.closeSession(s.session.id);
    const stored = await db.session.findUniqueOrThrow({ where: { id: s.session.id } });
    expect(stored.status).toBe("CANCELLED");
    expect(availLib.describeMissingPlayers(a.missing) ?? "").not.toContain("ne possède pas");
  });
});
