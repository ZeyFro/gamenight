import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

/**
 * Droit du premier (C050, PR 3) sur PostgreSQL réel : le ou les champions d'une saison proposent UN défi pendant la saison
 * suivante, hors quotas et sans condition de grade, validé par le staff ; refusé aux non-champions qui ne sont pas Ranker,
 * et après expiration du titre. Nécessite `TEST_DATABASE_URL` : suite SKIPPÉE sinon.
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
if (!url) console.warn("[tower-champion-proposal.integration.test] TEST_DATABASE_URL absente : suite SKIPPÉE, droit du premier NON validé sur SQL réel.");

const S1_START = new Date("2026-11-30T23:00:00Z");
const S1_END = new Date("2027-03-31T22:00:00Z");
const S2_END = new Date("2027-06-30T22:00:00Z");
/** Pendant S2 · 2027, la saison qui suit le podium de S1. */
const DURING_S2 = new Date("2027-04-20T12:00:00Z");

describe.skipIf(!url)("droit du premier : proposition de défi du champion (PostgreSQL)", () => {
  let db: PrismaClient;
  let lib: typeof import("./tower-challenge-proposals");
  const scope = "champ-" + randomUUID();
  const communityId = scope + "-c";
  const id = (name: string) => scope + "-" + name;
  let sequence = 0;
  const propose = (user: string, options: { champion?: boolean; at?: Date } = {}) => lib.proposeTowerChallenge(
    { communityId, userId: id(user), content: { title: "Défi " + user + " " + sequence++, instructions: "Consigne", rewardFloors: 2 }, champion: options.champion },
    options.at ?? DURING_S2,
  );

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    lib = await import("./tower-challenge-proposals");
  });
  async function cleanup() {
    await db.sensitiveOperationLog.deleteMany({ where: { communityRef: communityId } });
    await db.community.deleteMany({ where: { id: communityId } });
    await db.user.deleteMany({ where: { id: { startsWith: scope } } });
  }
  afterAll(async () => {
    if (db) { await cleanup(); await db.$disconnect(); }
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_CHALLENGE_PROPOSALS_ENABLED", "true");
    vi.stubEnv("TOWER_SEASON_AWARDS_ENABLED", "true");
    await cleanup();
    await db.community.create({ data: { id: communityId, name: communityId, slug: communityId, status: "ACTIVE", discordGuildId: scope + "-g", towerChallengesEnabled: true } });
    // champion et cochampion : rang 1 ex æquo de S1, non Ranker ; rankerChampion : champion ET Ranker ; second : 2e ;
    // regular : ni champion ni Ranker ; ranker : Ranker non champion ; staff : ADMIN.
    const users: [string, "MEMBER" | "ADMIN", number][] = [
      ["champion", "MEMBER", 6], ["cochampion", "MEMBER", 6], ["rankerChampion", "MEMBER", 40], ["second", "MEMBER", 4],
      ["regular", "MEMBER", 3], ["ranker", "MEMBER", 30], ["staff", "ADMIN", 0],
    ];
    for (const [name, role, floors] of users) {
      await db.user.create({ data: { id: id(name), discordId: id(name), discordName: name } });
      await db.membership.create({ data: { userId: id(name), communityId, role, status: "ACTIVE" } });
      await db.towerChallengeProgress.create({ data: { communityId, userId: id(name), floorsClimbed: BigInt(floors) } });
    }
    for (const [name, place] of [["champion", 1], ["cochampion", 1], ["rankerChampion", 1], ["second", 2]] as const) {
      await db.towerSeasonAward.create({
        data: { communityId, userId: id(name), seasonStartAt: S1_START, seasonName: "S1 · 2026-2027", place, awardedAt: S1_END, expiresAt: S2_END },
      });
    }
  });

  it("le champion non Ranker propose UN défi hors quotas, journalisé, en attente du staff", async () => {
    expect((await propose("champion")).status).toBe("not_ranker");
    expect((await propose("champion", { champion: true })).status).toBe("SUBMITTED");
    expect((await propose("champion", { champion: true })).status).toBe("champion_used");
    const rows = await db.towerChallengeProposal.findMany({ where: { communityId, proposerId: id("champion") } });
    expect(rows.map(row => row.status)).toEqual(["PENDING"]);
    expect(await db.sensitiveOperationLog.findMany({ where: { communityRef: communityId }, select: { action: true, actorId: true, outcome: true } }))
      .toEqual([{ action: "tower.champion_proposal", actorId: id("champion"), outcome: "proposal:" + rows[0].id }]);
  });

  it("chaque co-champion a son propre droit, une seule fois", async () => {
    expect((await propose("champion", { champion: true })).status).toBe("SUBMITTED");
    expect((await propose("cochampion", { champion: true })).status).toBe("SUBMITTED");
    expect((await propose("cochampion", { champion: true })).status).toBe("champion_used");
  });

  it("hors quotas : un champion Ranker qui a atteint ses limites propose encore une fois", async () => {
    expect((await propose("rankerChampion")).status).toBe("SUBMITTED");
    expect((await propose("rankerChampion")).status).toBe("SUBMITTED");
    expect((await propose("rankerChampion")).status).toBe("daily_limit");
    expect((await propose("rankerChampion", { champion: true })).status).toBe("SUBMITTED");
    expect(await db.towerChallengeProposal.count({ where: { communityId, proposerId: id("rankerChampion") } })).toBe(3);
  });

  it("refusé aux non-champions : 2e place, non-Ranker, Ranker ; après l'expiration du titre ; flag des distinctions éteint", async () => {
    expect((await propose("second", { champion: true })).status).toBe("not_champion");
    expect((await propose("regular", { champion: true })).status).toBe("not_champion");
    expect((await propose("regular")).status).toBe("not_ranker");
    expect((await propose("ranker", { champion: true })).status).toBe("not_champion");
    expect((await propose("champion", { champion: true, at: new Date(S2_END.getTime() + 1) })).status).toBe("not_champion");
    vi.stubEnv("TOWER_SEASON_AWARDS_ENABLED", "false");
    expect((await propose("champion", { champion: true })).status).toBe("not_champion");
    expect(await db.towerChallengeProposal.count({ where: { communityId } })).toBe(0);
  });

  it("aperçu du joueur et file du staff : droit signalé, validation par le staff comme toute proposition", async () => {
    const before = await lib.getTowerProposalOverview({ communityId, userId: id("champion") }, DURING_S2);
    expect(before).toMatchObject({ status: "OVERVIEW", eligible: false, champion: { seasonName: "S1 · 2026-2027", available: true } });
    expect(await lib.getTowerProposalOverview({ communityId, userId: id("regular") }, DURING_S2)).toMatchObject({ champion: null });
    await propose("champion", { champion: true });
    await propose("ranker");
    expect(await lib.getTowerProposalOverview({ communityId, userId: id("champion") }, DURING_S2)).toMatchObject({ champion: { available: false } });
    const queue = await lib.listPendingTowerProposals({ communityId, userId: id("staff") });
    if (queue.status !== "PENDING_LIST") throw new Error("file attendue");
    expect(queue.proposals.map(item => [item.proposer.discordName, item.champion])).toEqual([["champion", true], ["ranker", false]]);
    const championProposal = queue.proposals.find(item => item.champion)!;
    expect((await lib.decideTowerProposal({ communityId, userId: id("staff"), decision: { proposalId: championProposal.id, approve: true } })).status).toBe("APPROVED");
  });
});
