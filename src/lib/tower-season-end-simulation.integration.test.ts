import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

/**
 * C050 / C052 : SIMULATION de la fin de saison de bout en bout (décision du 30/11/2026, issue #679), sans attendre
 * avril 2027. Une seule chaîne, dans l'ordre du cron : crédits de S1 -> attribution du podium (titres, cadres, badges)
 * -> proposition d'annonce à l'approbateur -> approbation -> annonce Hall of Fame et rôle champion mis en file et
 * résolus -> exécution simulée du rôle -> droit du premier -> Hall of Fame. Discord simulé. Nécessite
 * `TEST_DATABASE_URL` : suite SKIPPÉE sinon.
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
if (!url) console.warn("[tower-season-end-simulation.integration.test] TEST_DATABASE_URL absente : suite SKIPPÉE, fin de saison NON simulée sur SQL réel.");

const APPROVER = "900000000000000011";
const CHANNEL = "900000000000000012";
const ROLE = "900000000000000013";
const S1_START = new Date("2026-11-30T23:00:00Z");
const S1_END = new Date("2027-03-31T22:00:00Z");
const S2_END = new Date("2027-06-30T22:00:00Z");
const HOUR = 3600000;

describe.skipIf(!url)("simulation de fin de saison S1 (C050, C052, PostgreSQL)", () => {
  let db: PrismaClient;
  let awards: typeof import("./tower-season-awards");
  let announce: typeof import("./tower-season-announce");
  let runner: typeof import("./tower-season-champion-role-runner");
  let proposals: typeof import("./tower-challenge-proposals");
  const scope = "endsim-" + randomUUID();
  const communityId = scope + "-c";
  const guildId = "810000000000000" + String(Math.floor(Math.random() * 900) + 100);
  const id = (name: string) => scope + "-" + name;
  const discord = { alpha: "710000000000000001", bravo: "710000000000000002", charlie: "710000000000000003", delta: "710000000000000004" };
  const names = Object.keys(discord) as (keyof typeof discord)[];
  let sequence = 0;

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    awards = await import("./tower-season-awards");
    announce = await import("./tower-season-announce");
    runner = await import("./tower-season-champion-role-runner");
    proposals = await import("./tower-challenge-proposals");
  });
  async function cleanup() {
    const events = await db.notificationEvent.findMany({ where: { communityId }, select: { id: true } });
    await db.notificationDelivery.deleteMany({ where: { eventId: { in: events.map(event => event.id) } } });
    await db.notificationEvent.deleteMany({ where: { communityId } });
    await db.sensitiveOperationLog.deleteMany({ where: { communityRef: communityId } });
    await db.community.deleteMany({ where: { id: communityId } });
    await db.user.deleteMany({ where: { id: { startsWith: scope } } });
  }
  afterAll(async () => {
    if (db) { await cleanup(); await db.$disconnect(); }
    vi.unstubAllEnvs();
  });
  async function credit(name: string, floors: number, when: string) {
    const assignedAt = new Date(new Date(when).getTime() - 2 * HOUR);
    return db.towerChallengeAttempt.create({
      data: {
        communityId, userId: id(name), definitionId: communityId + "-def", requestKey: "sim-" + sequence++, title: "Défi", instructions: "Consigne",
        rewardFloors: floors, status: "APPROVED", assignedAt, expiresAt: new Date(assignedAt.getTime() + 48 * HOUR), rewardedAt: new Date(when),
      },
    });
  }

  beforeEach(async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_CHALLENGE_PROPOSALS_ENABLED", "true");
    vi.stubEnv("TOWER_SEASON_AWARDS_ENABLED", "true");
    vi.stubEnv("TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED", "true");
    vi.stubEnv("TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID", APPROVER);
    vi.stubEnv("TOWER_DISCORD_HALL_OF_FAME_CHANNEL_ID", CHANNEL);
    vi.stubEnv("TOWER_SEASON_CHAMPION_ROLE_ID", ROLE);
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "false");
    await cleanup();
    await db.community.create({ data: { id: communityId, name: communityId, slug: communityId, status: "ACTIVE", discordGuildId: guildId, towerChallengesEnabled: true } });
    await db.user.createMany({ data: names.map(name => ({ id: id(name), discordId: discord[name], discordName: name })) });
    await db.membership.createMany({ data: names.map(name => ({ communityId, userId: id(name), status: "ACTIVE" as const })) });
    await db.towerChallengeDefinition.create({ data: { id: communityId + "-def", communityId, title: "Défi", instructions: "Consigne", rewardFloors: 1 } });
    // S1 : alpha 6 étages (1er), bravo 4 (2e), charlie 3 (3e), delta 1 (hors podium).
    await credit("alpha", 3, "2026-12-10T10:00:00Z");
    await credit("alpha", 3, "2027-02-10T10:00:00Z");
    await credit("bravo", 3, "2026-12-11T10:00:00Z");
    await credit("bravo", 1, "2027-02-11T10:00:00Z");
    await credit("charlie", 3, "2027-03-01T10:00:00Z");
    await credit("delta", 1, "2027-03-02T10:00:00Z");
  });

  it("de la clôture de S1 au droit du premier, sans avril 2027", async () => {
    const closing = new Date(S1_END.getTime() + HOUR);
    const key = { communityId, seasonStartAt: S1_START };

    // 1. Attribution automatique du podium : rien avant la fin de la saison, puis 3 lignes.
    expect((await awards.awardTowerSeasonTitles(new Date(S1_END.getTime() - HOUR))).awarded).toBe(0);
    expect(await awards.awardTowerSeasonTitles(closing)).toMatchObject({ awarded: 3, failed: 0, delayed: 0 });
    const rows = await db.towerSeasonAward.findMany({ where: { communityId }, orderBy: { place: "asc" } });
    expect(rows.map(row => [row.userId, row.place, row.seasonName])).toEqual([
      [id("alpha"), 1, "S1 · 2026-2027"], [id("bravo"), 2, "S1 · 2026-2027"], [id("charlie"), 3, "S1 · 2026-2027"],
    ]);
    expect(rows.every(row => row.expiresAt.getTime() === S2_END.getTime() && row.announcedAt === null)).toBe(true);

    // 2. Titres, cadres et badges visibles d'un autre membre ; rien pour le 4e.
    const honours = await awards.getTowerSeasonHonoursForProfile(id("delta"), id("alpha"), closing);
    expect(honours.active).toHaveLength(1);
    expect(honours.active[0]).toMatchObject({ place: 1, seasonName: "S1 · 2026-2027", expiresAt: S2_END });
    expect(honours.active[0].title).toBeTruthy();
    expect(honours.active[0].frameHex).toMatch(/^#/);
    expect(honours.badges).toHaveLength(1);
    expect(await awards.getTowerSeasonHonoursForProfile(id("alpha"), id("delta"), closing)).toEqual({ active: [], badges: [] });

    // 3. Annonce soumise à approbation : un MP à l'approbateur, aucune annonce ni rôle tant qu'il n'a pas décidé.
    await announce.proposeTowerSeasonAnnouncements(closing);
    const eventsOf = (eventType: string) => db.notificationEvent.findMany({ where: { communityId, eventType } });
    expect(await eventsOf("TOWER_SEASON_PODIUM_PROPOSAL")).toHaveLength(1);
    expect(await eventsOf("TOWER_SEASON_PODIUM_ANNOUNCE")).toHaveLength(0);
    expect(await eventsOf("TOWER_SEASON_CHAMPION_ROLE")).toHaveLength(0);
    expect(await announce.decideTowerSeasonAnnouncement({ decision: "approve", ...key, clickerDiscordId: discord.alpha, now: closing })).toBe("forbidden");
    expect(await announce.decideTowerSeasonAnnouncement({ decision: "approve", ...key, clickerDiscordId: APPROVER, now: closing })).toBe("approved");

    // 4. Après approbation : annonce Hall of Fame résolue vers le bon salon, rôle champion pour le seul 1er.
    const [announceEvent] = await eventsOf("TOWER_SEASON_PODIUM_ANNOUNCE");
    const announceDelivery = await db.notificationDelivery.findFirstOrThrow({ where: { eventId: announceEvent.id } });
    const announced = await announce.towerSeasonAnnounceResolver.resolve({ event: announceEvent, delivery: { ...announceDelivery, targetMessage: null }, now: closing });
    if (!announced.eligible || announced.action.kind !== "send_channel_message_verified") throw new Error("annonce attendue");
    expect(announced.action).toMatchObject({ channelId: CHANNEL, guildId });
    const [roleEvent, ...otherRoleEvents] = await eventsOf("TOWER_SEASON_CHAMPION_ROLE");
    expect(otherRoleEvents).toHaveLength(0);
    const alphaAward = rows[0];
    expect([roleEvent.sourceId, roleEvent.occurrence]).toEqual([alphaAward.id, "grant"]);
    const roleDelivery = await db.notificationDelivery.findFirstOrThrow({ where: { eventId: roleEvent.id } });
    expect((await announce.towerSeasonChampionRoleResolver.resolve({ event: roleEvent, delivery: { ...roleDelivery, targetMessage: null }, now: closing })).eligible).toBe(true);
    const role = { id: ROLE, name: "Champion de saison", position: 5, permissions: "0", managed: false };
    const api = {
      listRoles: vi.fn(async () => ({ ok: true as const, data: { roles: [role] } })),
      addRole: vi.fn(async () => ({ ok: true as const, data: { added: true as const } })),
      removeRole: vi.fn(async () => ({ ok: true as const, data: { removed: true as const } })),
    };
    expect(await runner.runChampionRoleAction({ intent: "grant", awardId: alphaAward.id, communityId }, new Date(Date.now() + 5000), api, closing)).toEqual({ ok: true, data: {} });
    expect(api.addRole).toHaveBeenCalledExactlyOnceWith(guildId, discord.alpha, ROLE);

    // 5. Droit du premier : le champion propose un défi hors quotas, une seule fois ; le 2e n'y a pas droit.
    await db.towerChallengeProgress.createMany({ data: names.map(name => ({ communityId, userId: id(name), floorsClimbed: BigInt(1) })) });
    const during = new Date("2027-04-20T12:00:00Z");
    const propose = (name: string) => proposals.proposeTowerChallenge(
      { communityId, userId: id(name), content: { title: "Défi du premier " + sequence++, instructions: "Consigne", rewardFloors: 2 }, champion: true }, during,
    );
    expect((await propose("alpha")).status).toBe("SUBMITTED");
    expect((await propose("alpha")).status).toBe("champion_used");
    expect((await propose("bravo")).status).toBe("not_champion");

    // 6. Hall of Fame : podium figé, lisible, et expiration du titre = retrait du rôle (le badge reste).
    const hall = await awards.getTowerHallOfFame({ userId: id("delta"), communityId });
    expect(hall.status).toBe("HALL");
    if (hall.status === "HALL") expect(hall.seasons[0].entries.map(entry => [entry.displayName, entry.place])).toEqual([["alpha", 1], ["bravo", 2], ["charlie", 3]]);
    const afterExpiry = new Date(S2_END.getTime() + 60_000);
    expect(await announce.sweepExpiredChampionRoles(afterExpiry)).toEqual({ queued: 1 });
    await runner.runChampionRoleAction({ intent: "revoke", awardId: alphaAward.id, communityId }, new Date(Date.now() + 5000), api, afterExpiry);
    expect(api.removeRole).toHaveBeenCalledWith(guildId, discord.alpha, ROLE);
    const later = await awards.getTowerSeasonHonoursForProfile(id("delta"), id("alpha"), afterExpiry);
    expect(later.active).toEqual([]);
    expect(later.badges).toHaveLength(1);
  });
});
