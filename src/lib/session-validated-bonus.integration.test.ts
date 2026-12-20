import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_VALIDATED_BONUS_DAILY_CAP, SESSION_VALIDATED_BONUS_ORGANIZER_EXTRA, XP_AMOUNTS, XP_SESSION_VALIDATED_BONUS } from "@/lib/xp";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
// Jamais de vraie annonce Discord depuis un test.
vi.mock("@/lib/discord-level-up", () => ({ announceLevelUp: vi.fn(async () => undefined) }));

if (!TEST_DATABASE_URL) console.warn("[session-validated-bonus] Postgres local absent : intégrations SKIPPÉES.");

// R04 : bonus d'XP versé une fois par (soirée, joueur) quand une soirée est validée (VOTING vers SCHEDULED).
describe.skipIf(!TEST_DATABASE_URL)("bonus « soirée validée » (Postgres local)", () => {
  let db: import("@prisma/client").PrismaClient;
  let sessionsLib: typeof import("./sessions");
  let bonusLib: typeof import("./session-validated-bonus");
  let serial = 0;
  let communityId: string;
  const sessionDate = () => new Date(Date.now() + 3 * 24 * 3600 * 1000);

  beforeAll(async () => {
    expect(new URL(TEST_DATABASE_URL!).hostname).toBe("127.0.0.1");
    db = (await import("@/lib/prisma")).prisma as typeof db;
    sessionsLib = await import("./sessions");
    bonusLib = await import("./session-validated-bonus");
  });
  afterAll(async () => { await db?.$disconnect(); });
  beforeEach(async () => {
    await db.$executeRawUnsafe('TRUNCATE "Membership", "Community", "UserGame", "Game", "User" CASCADE');
    vi.stubEnv("COMMUNITY_ISOLATION_ENABLED", "false");
    communityId = (await db.community.create({ data: { slug: "default", name: "Default", status: "ACTIVE" } })).id;
    (await import("./default-community")).resetDefaultCommunityIdCache();
  }, 30_000);

  const makeUser = async (name: string, cId: string | null = communityId) => {
    const u = await db.user.create({ data: { discordId: `bonus-${++serial}`, discordName: name } });
    if (cId) await db.membership.create({ data: { communityId: cId, userId: u.id, status: "ACTIVE" } });
    return u;
  };

  async function setup(creator?: { id: string }) {
    const organizer = creator ?? await makeUser("Créateur");
    const guests = [await makeUser("Invité 1"), await makeUser("Invité 2"), await makeUser("Invité 3")];
    const game = await db.game.create({ data: { name: `Jeu ${++serial}`, source: "MANUAL", addedById: organizer.id, minPlayers: 2, maxPlayers: 6 } });
    const session = await db.session.create({
      data: {
        date: sessionDate(), createdById: organizer.id, communityId, visibility: "PRIVATE", status: "VOTING", announceViaBot: false,
        invites: { create: guests.map((g) => ({ userId: g.id, invitedById: organizer.id, status: "ACTIVE" as const })) },
      },
    });
    const proposal = await db.proposal.create({ data: { sessionId: session.id, gameId: game.id, proposedById: organizer.id } });
    const vote = (userId: string) => db.vote.create({ data: { proposalId: proposal.id, userId } });
    return { organizer, guests, game, session, vote };
  }

  const stats = (userId: string) => db.communityMemberStats.findUniqueOrThrow({ where: { communityId_userId: { communityId, userId } } });
  const bonusCount = (userId: string) => db.xpEvent.count({ where: { userId, reason: "SESSION_VALIDATED_BONUS" } });

  it("la validation verse le bonus aux votants confirmés, plus l'extra à l'organisateur, sur les trois compteurs", async () => {
    const s = await setup();
    await s.vote(s.organizer.id); await s.vote(s.guests[0].id); await s.vote(s.guests[1].id);
    await sessionsLib.closeSession(s.session.id);
    expect((await db.session.findUniqueOrThrow({ where: { id: s.session.id } })).status).toBe("SCHEDULED");

    const org = await stats(s.organizer.id);
    const bonusOrg = XP_SESSION_VALIDATED_BONUS + SESSION_VALIDATED_BONUS_ORGANIZER_EXTRA;
    expect(org).toMatchObject({ xpTotal: XP_AMOUNTS.PARTICIPATE + bonusOrg, xpBalance: XP_AMOUNTS.PARTICIPATE + bonusOrg, xpLifetime: XP_AMOUNTS.PARTICIPATE + bonusOrg });
    const guest = await stats(s.guests[0].id);
    expect(guest).toMatchObject({ xpTotal: XP_AMOUNTS.PARTICIPATE + XP_SESSION_VALIDATED_BONUS, xpLifetime: XP_AMOUNTS.PARTICIPATE + XP_SESSION_VALIDATED_BONUS });
    const event = await db.xpEvent.findFirstOrThrow({ where: { userId: s.guests[0].id, reason: "SESSION_VALIDATED_BONUS" } });
    expect(event).toMatchObject({ sourceId: s.session.id, amount: XP_SESSION_VALIDATED_BONUS, communityId });
  });

  it("un invité qui n'a pas voté pour le jeu retenu ne reçoit rien", async () => {
    const s = await setup();
    await s.vote(s.organizer.id); await s.vote(s.guests[0].id);
    await sessionsLib.closeSession(s.session.id);
    expect(await bonusCount(s.guests[1].id)).toBe(0);
    expect(await bonusCount(s.guests[2].id)).toBe(0);
    expect(await bonusCount(s.guests[0].id)).toBe(1);
  });

  it("rejouer la validation ne verse rien de plus", async () => {
    const s = await setup();
    await s.vote(s.organizer.id); await s.vote(s.guests[0].id);
    await sessionsLib.closeSession(s.session.id);
    const before = await stats(s.guests[0].id);
    expect(await sessionsLib.closeSession(s.session.id)).toBeNull();
    expect(await bonusLib.awardSessionValidatedBonus({ id: s.session.id, communityId, createdById: s.organizer.id }, [s.organizer.id, s.guests[0].id])).toBe(0);
    expect(await stats(s.guests[0].id)).toMatchObject({ xpTotal: before.xpTotal });
    expect(await bonusCount(s.guests[0].id)).toBe(1);
  });

  it("une soirée annulée faute de joueurs, ou restée en vote, ne rapporte aucun bonus", async () => {
    const s = await setup();
    await sessionsLib.closeSession(s.session.id); // aucune proposition votée : reste en attente de choix
    const t = await setup();
    await db.game.update({ where: { id: t.game.id }, data: { minPlayers: 6 } });
    await t.vote(t.guests[0].id);
    await sessionsLib.closeSession(t.session.id); // quorum non atteint : annulée
    expect((await db.session.findUniqueOrThrow({ where: { id: t.session.id } })).status).toBe("CANCELLED");
    expect(await db.xpEvent.count({ where: { reason: "SESSION_VALIDATED_BONUS" } })).toBe(0);
  });

  it("un seul joueur confirmé : pas de bonus", async () => {
    const s = await setup();
    await s.vote(s.organizer.id);
    await sessionsLib.closeSession(s.session.id);
    expect(await db.xpEvent.count({ where: { reason: "SESSION_VALIDATED_BONUS" } })).toBe(0);
  });

  it("l'organisateur sans vote n'a pas l'extra : seuls les confirmés sont payés", async () => {
    const s = await setup();
    await s.vote(s.guests[0].id); await s.vote(s.guests[1].id);
    await sessionsLib.closeSession(s.session.id);
    expect(await bonusCount(s.organizer.id)).toBe(0);
    expect((await db.xpEvent.findFirstOrThrow({ where: { userId: s.guests[0].id, reason: "SESSION_VALIDATED_BONUS" } })).amount).toBe(XP_SESSION_VALIDATED_BONUS);
  });

  it("l'annulation ultérieure ne retire pas le bonus", async () => {
    const s = await setup();
    await s.vote(s.organizer.id); await s.vote(s.guests[0].id);
    await sessionsLib.closeSession(s.session.id);
    await sessionsLib.cancelSession(s.session.id);
    expect(await bonusCount(s.guests[0].id)).toBe(1);
  });

  it("plafond glissant : au plus 3 bonus par joueur et par 24 h, puis de nouveau possible après", async () => {
    const organizer = await makeUser("Serial");
    const friend = await makeUser("Ami");
    for (let i = 0; i < SESSION_VALIDATED_BONUS_DAILY_CAP + 2; i++) {
      await bonusLib.awardSessionValidatedBonus({ id: `serie-${i}`, communityId, createdById: organizer.id }, [organizer.id, friend.id]);
    }
    expect(await bonusCount(organizer.id)).toBe(SESSION_VALIDATED_BONUS_DAILY_CAP);
    expect(await bonusCount(friend.id)).toBe(SESSION_VALIDATED_BONUS_DAILY_CAP);
    await db.xpEvent.updateMany({ where: { reason: "SESSION_VALIDATED_BONUS" }, data: { createdAt: new Date(Date.now() - 25 * 3600 * 1000) } });
    await bonusLib.awardSessionValidatedBonus({ id: "apres", communityId, createdById: organizer.id }, [organizer.id, friend.id]);
    expect(await bonusCount(organizer.id)).toBe(SESSION_VALIDATED_BONUS_DAILY_CAP + 1);
  });

  it("isolation : sans Membership ACTIVE dans la communauté de la soirée, rien ; le bonus va dans la communauté de la soirée", async () => {
    const other = await db.community.create({ data: { slug: "autre", name: "Autre", status: "ACTIVE" } });
    const outsider = await makeUser("Hors communauté", other.id);
    const member = await makeUser("Membre");
    const orga = await makeUser("Orga");
    await bonusLib.awardSessionValidatedBonus({ id: "iso-1", communityId, createdById: orga.id }, [outsider.id, member.id, orga.id]);
    expect(await bonusCount(outsider.id)).toBe(0);
    expect(await db.xpEvent.count({ where: { userId: member.id, reason: "SESSION_VALIDATED_BONUS", communityId } })).toBe(1);
    expect(await db.xpEvent.count({ where: { communityId: other.id } })).toBe(0);
  });
});
