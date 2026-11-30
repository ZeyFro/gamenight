import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** C043 : un tournoi privé n'est accessible qu'à son créateur et à ses invités (un non-invité = comme s'il n'existait pas). */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  if (!TEST_DATABASE_URL) return { prisma: {} as unknown };
  return { prisma: new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) };
});

describe.skipIf(!TEST_DATABASE_URL)("tournoi privé (intégration Postgres)", () => {
  let db: import("@prisma/client").PrismaClient;
  let n = 0;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as import("@prisma/client").PrismaClient;
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.$executeRawUnsafe(`TRUNCATE "NotificationDelivery", "NotificationEvent", "TournamentMatch", "TournamentParticipant", "Tournament", "Game", "User" CASCADE`);
  });

  async function makeUser() {
    n += 1;
    const user = await db.user.create({ data: { discordId: `priv-${n}`, discordName: `priv-${n}` } });
    await db.membership.create({
      data: { userId: user.id, communityId: await (await import("@/lib/default-community")).getDefaultCommunityId(), status: "ACTIVE" },
    });
    return user;
  }

  it("non-invité : 404 (accès, liste, inscription refusés) ; invité et créateur : accès ; public inchangé", async () => {
    const { canAccessTournament } = await import("@/lib/community-access");
    const { registerTournamentParticipant } = await import("@/lib/tournament-registration");
    const { tournamentVisibleWhere } = await import("@/lib/tournament-private");
    const creator = await makeUser();
    const invitee = await makeUser();
    const outsider = await makeUser();
    const game = await db.game.create({ data: { name: "jeu-priv", source: "MANUAL", addedById: creator.id } });
    const base = { gameId: game.id, createdById: creator.id, maxPlayers: 4, announceViaBot: false };
    const priv = await db.tournament.create({ data: { ...base, name: "prive", isPrivate: true, inviteeIds: [invitee.id] } });
    const pub = await db.tournament.create({ data: { ...base, name: "public" } });

    expect(await canAccessTournament(outsider.id, priv.id)).toBe(false);
    expect(await registerTournamentParticipant(outsider.id, priv.id)).toBe("unavailable");
    expect(await canAccessTournament(invitee.id, priv.id)).toBe(true);
    expect(await canAccessTournament(creator.id, priv.id)).toBe(true);
    expect(await registerTournamentParticipant(invitee.id, priv.id)).toBe("registered");
    expect(await canAccessTournament(outsider.id, pub.id)).toBe(true);

    const listed = async (viewerId: string) =>
      (await db.tournament.findMany({ where: { AND: [tournamentVisibleWhere(viewerId)] }, select: { name: true }, orderBy: { name: "asc" } })).map((t) => t.name);
    expect(await listed(outsider.id)).toEqual(["public"]);
    expect(await listed(invitee.id)).toEqual(["prive", "public"]);
    expect(await listed(creator.id)).toEqual(["prive", "public"]);
  });
});
