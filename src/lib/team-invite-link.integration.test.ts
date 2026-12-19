import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  return { prisma: TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: TEST_DATABASE_URL }) : {} };
});
if (!TEST_DATABASE_URL) console.warn("[team-invite-link] TEST_DATABASE_URL absente : tests PostgreSQL SKIPPÉS, lien d'invitation NON validé sur SQL réel.");

import { fillTeamToSize } from "./test-helpers/fill-team";

describe.skipIf(!TEST_DATABASE_URL)("lien d'invitation d'équipe : PostgreSQL isolé", () => {
  let db: import("@prisma/client").PrismaClient;
  let flow: typeof import("./team-invite-link-flow");
  let link: typeof import("./team-invite-link");
  let teams: typeof import("./community-teams");
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as unknown as typeof db;
    flow = await import("./team-invite-link-flow");
    link = await import("./team-invite-link");
    teams = await import("./community-teams");
  });
  afterAll(async () => { await db?.$disconnect(); vi.unstubAllEnvs(); });
  beforeEach(async () => {
    vi.stubEnv("AUTH_SECRET", "secret-de-test-assez-long-0123456789");
    await db.$executeRawUnsafe(`TRUNCATE "RateLimitWindow", "CommunityTeamMember", "CommunityTeam", "Membership", "User", "Game", "Community" CASCADE`);
    ids.community = (await db.community.create({ data: { slug: "tower-link", name: "The Tower", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    ids.other = (await db.community.create({ data: { slug: "other-link", name: "Other", status: "ACTIVE", communityTeamsEnabled: true } })).id;
    const run = Math.random().toString(36).slice(2, 8);
    for (const name of ["leader", "ana", "bob", "cleo", "outsider", "stranger"]) {
      ids[name] = (await db.user.create({ data: { discordId: `${name}-${run}`, discordName: name } })).id;
    }
    for (const [userId, communityId] of [[ids.leader, ids.community], [ids.ana, ids.community], [ids.bob, ids.community], [ids.cleo, ids.community], [ids.outsider, ids.other]]) {
      await db.membership.create({ data: { userId, communityId, status: "ACTIVE", joinedAt: new Date() } });
    }
    expect(await teams.createCommunityTeam({
      userId: ids.leader, communityId: ids.community, gameId: null, name: "Les Potes", description: "Équipe créée depuis Discord.", platform: "Multiplateforme", maxMembers: 50,
    })).toBe("created");
    ids.team = (await db.communityTeam.findFirstOrThrow({ where: { communityId: ids.community } })).id;
    ids.token = link.createTeamInviteToken(ids.team)!;
  });

  const members = () => db.communityTeamMember.count({ where: { teamId: ids.team } });

  it("un membre actif rejoint par le lien : mêmes règles que /equipe rejoindre", async () => {
    expect(await flow.loadTeamInviteLanding(ids.ana, ids.token)).toMatchObject({ status: "ok", teamName: "Les Potes", members: 1, capacity: 50, recruiting: true, isMember: false });
    expect(await flow.joinTeamByInviteToken(ids.ana, ids.token)).toEqual({ status: "joined", communityId: ids.community, teamId: ids.team });
    expect(await members()).toBe(2);
    expect(await flow.loadTeamInviteLanding(ids.ana, ids.token)).toMatchObject({ status: "ok", isMember: true });
    expect(await flow.joinTeamByInviteToken(ids.ana, ids.token)).toMatchObject({ status: "already" });
    expect(await members()).toBe(2);
  });

  it("refuse une personne déjà dans une autre équipe, sans rien changer", async () => {
    expect(await teams.createCommunityTeam({
      userId: ids.bob, communityId: ids.community, gameId: null, name: "Autres Potes", description: "Équipe créée depuis Discord.", platform: "Multiplateforme", maxMembers: 50,
    })).toBe("created");
    expect(await flow.joinTeamByInviteToken(ids.bob, ids.token)).toMatchObject({ status: "already_team" });
    expect(await members()).toBe(1);
  });

  it("délai après un départ : refus avec la DATE DE FIN (départ + 7 jours)", async () => {
    const left = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await db.membership.update({ where: { communityId_userId: { communityId: ids.community, userId: ids.cleo } }, data: { lastTeamLeftAt: left } });
    const result = await flow.joinTeamByInviteToken(ids.cleo, ids.token);
    expect(result.status).toBe("cooldown");
    expect(result.status === "cooldown" ? result.cooldownEnd?.getTime() : null).toBe(left.getTime() + 7 * 24 * 60 * 60 * 1000);
    expect(await members()).toBe(1);
  });

  it("recrutement fermé = lien désactivé ; rouvert = lien de nouveau valable (même jeton)", async () => {
    expect(await teams.setCommunityTeamRecruitment(ids.leader, ids.community, ids.team, false)).toBe("saved");
    expect(await flow.joinTeamByInviteToken(ids.ana, ids.token)).toMatchObject({ status: "closed" });
    expect(await flow.loadTeamInviteLanding(ids.ana, ids.token)).toMatchObject({ status: "ok", recruiting: false });
    expect(await members()).toBe(1);
    expect(await teams.setCommunityTeamRecruitment(ids.leader, ids.community, ids.team, true)).toBe("saved");
    expect(await flow.joinTeamByInviteToken(ids.ana, ids.token)).toMatchObject({ status: "joined" });
  });

  it("capacité : la règle des 50 s'applique, même à une équipe créée avec l'ancienne valeur 4", async () => {
    await db.communityTeam.update({ where: { id: ids.team }, data: { maxMembers: 4 } });
    await fillTeamToSize(db, ids.community, ids.team, 49);
    expect(await flow.joinTeamByInviteToken(ids.ana, ids.token)).toMatchObject({ status: "joined" });
    expect(await members()).toBe(50);
    expect(await flow.loadTeamInviteLanding(ids.bob, ids.token)).toMatchObject({ status: "ok", members: 50, capacity: 50 });
    expect(await flow.joinTeamByInviteToken(ids.bob, ids.token)).toMatchObject({ status: "full" });
    expect(await members()).toBe(50);
  });

  it("un compte sans Membership ACTIVE dans la communauté, ou d'une autre communauté, ne rejoint rien", async () => {
    expect(await flow.joinTeamByInviteToken(ids.stranger, ids.token)).toMatchObject({ status: "unavailable" });
    expect(await flow.loadTeamInviteLanding(ids.stranger, ids.token)).toMatchObject({ status: "unavailable" });
    // Membre ACTIF d'une AUTRE communauté : l'équipe n'y est pas visible, le lien ne la révèle pas.
    expect(await flow.loadTeamInviteLanding(ids.outsider, ids.token)).toMatchObject({ status: "missing" });
    expect(await flow.joinTeamByInviteToken(ids.outsider, ids.token)).toMatchObject({ status: "missing" });
    await db.membership.update({ where: { communityId_userId: { communityId: ids.community, userId: ids.ana } }, data: { status: "REMOVED" } });
    expect(await flow.joinTeamByInviteToken(ids.ana, ids.token)).toMatchObject({ status: "unavailable" });
    expect(await members()).toBe(1);
  });

  it("une équipe dissoute n'est pas ressuscitée par son ancien lien", async () => {
    expect(await teams.dissolveCommunityTeam(ids.leader, ids.community, ids.team, { authority: "creator" })).toBe("dissolved");
    expect(await flow.loadTeamInviteLanding(ids.ana, ids.token)).toMatchObject({ status: "missing" });
    expect(await flow.joinTeamByInviteToken(ids.ana, ids.token)).toMatchObject({ status: "closed" });
    expect(await members()).toBe(0);
  });

  it("jeton falsifié ou expiré : « invalid », puis limite partagée après 10 essais, sans écrire dans l'équipe", async () => {
    const forged = `${ids.team}.${ids.token.split(".")[1]}.${"A".repeat(32)}`;
    for (let attempt = 0; attempt < 10; attempt += 1) expect(await flow.joinTeamByInviteToken(ids.ana, forged)).toEqual({ status: "invalid" });
    expect(await flow.joinTeamByInviteToken(ids.ana, forged)).toEqual({ status: "rate" });
    expect(await flow.loadTeamInviteLanding(ids.ana, forged)).toEqual({ status: "rate" });
    // Un autre compte n'est pas bloqué, et le vrai lien fonctionne toujours pour lui.
    expect(await flow.joinTeamByInviteToken(ids.bob, ids.token)).toMatchObject({ status: "joined" });
    expect(await members()).toBe(2);
    const expired = link.createTeamInviteToken(ids.team, Date.now() - 90 * 24 * 60 * 60 * 1000)!;
    expect(await flow.joinTeamByInviteToken(ids.cleo, expired)).toEqual({ status: "invalid" });
  });

  it("sans AUTH_SECRET : aucun jeton ne s'accepte (échec fermé)", async () => {
    vi.stubEnv("AUTH_SECRET", "");
    expect(link.createTeamInviteToken(ids.team)).toBeNull();
    expect(await flow.joinTeamByInviteToken(ids.ana, ids.token)).toEqual({ status: "invalid" });
    expect(await members()).toBe(1);
  });
});
