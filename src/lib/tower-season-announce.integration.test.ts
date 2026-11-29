import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { NotificationDelivery, NotificationEvent, PrismaClient } from "@prisma/client";

/**
 * Annonce du podium de saison et rôle « Champion de saison » (C050, PR 2) sur PostgreSQL réel, Discord simulé :
 * sans approbation, aucune écriture Discord n'est mise en file (seul le MP de proposition) ; approbation unique
 * (rejeu sans doublon), ex æquo au rang 1, refus enregistré, expiration du titre et retrait du rôle, garde de
 * lancement. Nécessite `TEST_DATABASE_URL` : suite SKIPPÉE sinon. Aucun appel Discord réel.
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
if (!url) console.warn("[tower-season-announce.integration.test] TEST_DATABASE_URL absente : suite SKIPPÉE, annonce du podium NON validée sur SQL réel.");

const APPROVER = "900000000000000001";
const CHANNEL = "900000000000000002";
const ROLE = "900000000000000003";
const S1_START = new Date("2026-11-30T23:00:00Z");
const S1_END = new Date("2027-03-31T22:00:00Z");
const S2_END = new Date("2027-06-30T22:00:00Z");

describe.skipIf(!url)("annonce du podium de saison (PostgreSQL)", () => {
  let db: PrismaClient;
  let lib: typeof import("./tower-season-announce");
  let runner: typeof import("./tower-season-champion-role-runner");
  const scope = "hofann-" + randomUUID();
  const communityId = scope + "-c";
  const guildId = "800000000000000" + String(Math.floor(Math.random() * 900) + 100);
  const id = (name: string) => scope + "-" + name;
  const discord = { alpha: "700000000000000001", bravo: "700000000000000002", charlie: "700000000000000003", delta: "700000000000000004" };
  const key = { communityId, seasonStartAt: S1_START };

  beforeAll(async () => {
    db = (await import("@/lib/prisma")).prisma as PrismaClient;
    lib = await import("./tower-season-announce");
    runner = await import("./tower-season-champion-role-runner");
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

  const NOW = new Date(S1_END.getTime() + 60 * 60_000);
  const events = (eventType?: string) => db.notificationEvent.findMany({ where: { communityId, ...(eventType ? { eventType } : {}) }, orderBy: { createdAt: "asc" } });
  const deliveriesOf = async (eventType: string) => {
    const rows = await events(eventType);
    return db.notificationDelivery.findMany({ where: { eventId: { in: rows.map(row => row.id) } }, orderBy: { sequence: "asc" } });
  };
  const input = (event: NotificationEvent, delivery: NotificationDelivery, now = NOW) => ({ event, delivery: { ...delivery, targetMessage: null }, now });
  async function award(name: keyof typeof discord, place: number, seasonStartAt = S1_START, expiresAt = S2_END) {
    return db.towerSeasonAward.create({
      data: { communityId, userId: id(name), seasonStartAt, seasonName: seasonStartAt === S1_START ? "S1 · 2026-2027" : "S3 · 2026", place, awardedAt: NOW, expiresAt, floors: 6 - place },
    });
  }

  beforeEach(async () => {
    vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
    vi.stubEnv("TOWER_SEASON_AWARDS_ENABLED", "true");
    vi.stubEnv("TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED", "true");
    vi.stubEnv("TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID", APPROVER);
    vi.stubEnv("TOWER_DISCORD_HALL_OF_FAME_CHANNEL_ID", CHANNEL);
    vi.stubEnv("TOWER_SEASON_CHAMPION_ROLE_ID", ROLE);
    vi.stubEnv("NOTIFICATION_EXECUTOR_ENABLED", "false");
    await cleanup();
    await db.community.create({ data: { id: communityId, name: communityId, slug: communityId, status: "ACTIVE", discordGuildId: guildId, towerChallengesEnabled: true } });
    await db.user.createMany({ data: (Object.keys(discord) as (keyof typeof discord)[]).map(name => ({ id: id(name), discordId: discord[name], discordName: name })) });
    await db.membership.createMany({ data: (Object.keys(discord) as (keyof typeof discord)[]).map(name => ({ communityId, userId: id(name), status: "ACTIVE" as const })) });
    // alpha et bravo : champions ex æquo ; charlie 3e ; delta hors podium.
    await award("alpha", 1);
    await award("bravo", 1);
    await award("charlie", 3);
  });

  it("interrupteur éteint ou approbateur absent : aucune proposition, aucune écriture", async () => {
    vi.stubEnv("TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED", "false");
    expect(await lib.proposeTowerSeasonAnnouncements(NOW)).toEqual({ proposed: 0 });
    vi.stubEnv("TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED", "true");
    vi.stubEnv("TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID", "");
    expect(await lib.proposeTowerSeasonAnnouncements(NOW)).toEqual({ proposed: 0 });
    expect(await events()).toHaveLength(0);
  });

  it("sans approbation : un seul MP de proposition (rejeu sans doublon), aucune annonce ni rôle", async () => {
    await lib.proposeTowerSeasonAnnouncements(NOW);
    await lib.proposeTowerSeasonAnnouncements(new Date(NOW.getTime() + 60_000));
    expect((await events()).map(event => event.eventType)).toEqual(["TOWER_SEASON_PODIUM_PROPOSAL"]);
    const [dm] = await deliveriesOf("TOWER_SEASON_PODIUM_PROPOSAL");
    expect(await deliveriesOf("TOWER_SEASON_PODIUM_PROPOSAL")).toHaveLength(1);
    expect(dm).toMatchObject({ channel: "DISCORD_DM", recipientKey: `discord:${APPROVER}` });
    const [event] = await events("TOWER_SEASON_PODIUM_PROPOSAL");
    const resolution = await lib.towerSeasonProposalResolver.resolve(input(event, dm));
    expect(resolution.eligible).toBe(true);
    if (!resolution.eligible || resolution.action.kind !== "send_direct_message") throw new Error("MP attendu");
    expect(resolution.action.userId).toBe(APPROVER);
    expect(resolution.action.message.content).toContain("Publier l'annonce du podium de S1 · 2026-2027 dans ⭐・hall-of-fame ?");
    expect(resolution.action.message.content).not.toContain("<@");
    expect(resolution.action.message.allowedMentions).toEqual({ parse: [] });
    expect(await db.towerSeasonAward.count({ where: { communityId, announcedAt: { not: null } } })).toBe(0);
  });

  it("seul l'approbateur décide ; l'approbation pose announcedAt une fois et met en file l'annonce et le rôle des deux champions", async () => {
    expect(await lib.decideTowerSeasonAnnouncement({ decision: "approve", ...key, clickerDiscordId: discord.alpha, now: NOW })).toBe("forbidden");
    expect(await events()).toHaveLength(0);
    expect(await lib.decideTowerSeasonAnnouncement({ decision: "approve", ...key, clickerDiscordId: APPROVER, now: NOW })).toBe("approved");
    // Rejeu (second clic, clics simultanés, puis refus tardif) : rien de plus.
    const again = await Promise.all([
      lib.decideTowerSeasonAnnouncement({ decision: "approve", ...key, clickerDiscordId: APPROVER }),
      lib.decideTowerSeasonAnnouncement({ decision: "approve", ...key, clickerDiscordId: APPROVER }),
    ]);
    expect(again).toEqual(["already_decided", "already_decided"]);
    expect(await lib.decideTowerSeasonAnnouncement({ decision: "refuse", ...key, clickerDiscordId: APPROVER })).toBe("already_decided");

    const rows = await db.towerSeasonAward.findMany({ where: { communityId } });
    expect(rows.every(row => row.announcedAt?.getTime() === NOW.getTime())).toBe(true);
    expect(await deliveriesOf("TOWER_SEASON_PODIUM_ANNOUNCE")).toHaveLength(1);
    const roleEvents = await events("TOWER_SEASON_CHAMPION_ROLE");
    expect(roleEvents.map(event => [event.sourceId, event.occurrence]).sort()).toEqual(
      rows.filter(row => row.place === 1).map(row => [row.id, "grant"]).sort(),
    );
    expect(await db.sensitiveOperationLog.findMany({ where: { communityRef: communityId }, select: { action: true, outcome: true } }))
      .toEqual([{ action: "tower.season_announce_approve", outcome: "approved" }]);

    // Annonce : salon vérifié, lauréats mentionnés seulement.
    const [announceEvent] = await events("TOWER_SEASON_PODIUM_ANNOUNCE");
    const [announceDelivery] = await deliveriesOf("TOWER_SEASON_PODIUM_ANNOUNCE");
    const announce = await lib.towerSeasonAnnounceResolver.resolve(input(announceEvent, announceDelivery));
    if (!announce.eligible || announce.action.kind !== "send_channel_message_verified") throw new Error("annonce attendue");
    expect(announce.action).toMatchObject({ channelId: CHANNEL, guildId });
    expect(announce.action.message.allowedMentions).toEqual({ parse: [], users: [discord.alpha, discord.bravo, discord.charlie] });
    expect(announce.action.message.content).toContain(`<@${discord.alpha}>`);
    // Salon pas encore configuré : nouvel essai plus tard, jamais un échec définitif après approbation.
    vi.stubEnv("TOWER_DISCORD_HALL_OF_FAME_CHANNEL_ID", "");
    expect(await lib.towerSeasonAnnounceResolver.resolve(input(announceEvent, announceDelivery))).toEqual({ eligible: false, reason: "configuration_unavailable" });
    vi.stubEnv("TOWER_DISCORD_HALL_OF_FAME_CHANNEL_ID", CHANNEL);
    // La proposition encore en file n'est plus envoyée une fois le podium décidé.
    await lib.proposeTowerSeasonAnnouncements(NOW);
    expect(await events("TOWER_SEASON_PODIUM_PROPOSAL")).toHaveLength(0);
  });

  it("refus : enregistré, aucune annonce ni rôle, une approbation ultérieure est refusée", async () => {
    await lib.proposeTowerSeasonAnnouncements(NOW);
    expect(await lib.decideTowerSeasonAnnouncement({ decision: "refuse", ...key, clickerDiscordId: APPROVER, now: NOW })).toBe("refused");
    expect(await lib.decideTowerSeasonAnnouncement({ decision: "approve", ...key, clickerDiscordId: APPROVER })).toBe("already_decided");
    expect(await db.towerSeasonAward.count({ where: { communityId, announcedAt: { not: null } } })).toBe(0);
    expect((await events()).map(event => event.eventType)).toEqual(["TOWER_SEASON_PODIUM_PROPOSAL"]);
    expect(await db.sensitiveOperationLog.findMany({ where: { communityRef: communityId }, select: { action: true } }))
      .toEqual([{ action: "tower.season_announce_refuse" }]);
    // Le MP encore en file n'est plus envoyé.
    const [event] = await events("TOWER_SEASON_PODIUM_PROPOSAL");
    const [dm] = await deliveriesOf("TOWER_SEASON_PODIUM_PROPOSAL");
    expect(await lib.towerSeasonProposalResolver.resolve(input(event, dm))).toEqual({ eligible: false, reason: "expired" });
  });

  it("annonce ou rôle mis en file sans approbation (état incohérent) : jamais exécutés", async () => {
    const forged = await db.notificationEvent.create({ data: { communityId, category: "ADMIN", eventType: "TOWER_SEASON_PODIUM_ANNOUNCE", sourceId: `${communityId}:${S1_START.getTime()}` } });
    const delivery = await db.notificationDelivery.create({
      data: { eventId: forged.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND", recipientKey: "channel", targetSlot: `${guildId}:ADMIN:hof-announce:${communityId}:${S1_START.getTime()}` },
    });
    expect(await lib.towerSeasonAnnounceResolver.resolve(input(forged, delivery))).toEqual({ eligible: false, reason: "expired" });
    const champion = await db.towerSeasonAward.findFirstOrThrow({ where: { communityId, userId: id("alpha") } });
    const roleEvent = await db.notificationEvent.create({ data: { communityId, category: "ADMIN", eventType: "TOWER_SEASON_CHAMPION_ROLE", sourceId: champion.id, occurrence: "grant" } });
    const roleDelivery = await db.notificationDelivery.create({
      data: { eventId: roleEvent.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND", recipientKey: `award:${champion.id}`, targetSlot: `${guildId}:ADMIN:hof-role:${champion.id}:grant` },
    });
    expect(await lib.towerSeasonChampionRoleResolver.resolve(input(roleEvent, roleDelivery))).toEqual({ eligible: false, reason: "expired" });
  });

  it("expiration du titre : retrait du rôle mis en file une fois par champion, et le rôle reste à qui garde un autre titre", async () => {
    await lib.decideTowerSeasonAnnouncement({ decision: "approve", ...key, clickerDiscordId: APPROVER, now: NOW });
    const afterExpiry = new Date(S2_END.getTime() + 60_000);
    expect(await lib.sweepExpiredChampionRoles(new Date(S2_END.getTime() - 60_000))).toEqual({ queued: 0 });
    await lib.sweepExpiredChampionRoles(afterExpiry);
    await lib.sweepExpiredChampionRoles(new Date(afterExpiry.getTime() + 60_000));
    const revokes = (await events("TOWER_SEASON_CHAMPION_ROLE")).filter(event => event.occurrence === "revoke");
    expect(revokes).toHaveLength(2);

    // Résolution : la révocation est éligible après expiration ; l'attribution ne l'est plus.
    const [revokeEvent] = revokes;
    const revokeDelivery = await db.notificationDelivery.findFirstOrThrow({ where: { eventId: revokeEvent.id } });
    expect((await lib.towerSeasonChampionRoleResolver.resolve(input(revokeEvent, revokeDelivery, afterExpiry))).eligible).toBe(true);
    const grantEvent = (await events("TOWER_SEASON_CHAMPION_ROLE")).find(event => event.occurrence === "grant" && event.sourceId === revokeEvent.sourceId)!;
    const grantDelivery = await db.notificationDelivery.findFirstOrThrow({ where: { eventId: grantEvent.id } });
    expect(await lib.towerSeasonChampionRoleResolver.resolve(input(grantEvent, grantDelivery, afterExpiry))).toEqual({ eligible: false, reason: "expired" });

    // Exécution simulée : bravo est encore champion d'une saison plus récente (titre valable, approuvé) → rôle gardé.
    const bravoAward = await db.towerSeasonAward.findFirstOrThrow({ where: { communityId, userId: id("bravo"), seasonStartAt: S1_START } });
    await db.towerSeasonAward.create({
      data: { communityId, userId: id("bravo"), seasonStartAt: new Date("2027-03-31T22:00:00Z"), seasonName: "S2 · 2027", place: 1, awardedAt: afterExpiry, expiresAt: new Date("2027-08-31T22:00:00Z"), announcedAt: afterExpiry },
    });
    const api = { listRoles: vi.fn(), addRole: vi.fn(), removeRole: vi.fn(async () => ({ ok: true as const, data: { removed: true as const } })) };
    expect(await runner.runChampionRoleAction({ intent: "revoke", awardId: bravoAward.id, communityId }, new Date(Date.now() + 5000), api, afterExpiry)).toEqual({ ok: true, data: {} });
    expect(api.removeRole).not.toHaveBeenCalled();
    const alphaAward = await db.towerSeasonAward.findFirstOrThrow({ where: { communityId, userId: id("alpha") } });
    await runner.runChampionRoleAction({ intent: "revoke", awardId: alphaAward.id, communityId }, new Date(Date.now() + 5000), api, afterExpiry);
    expect(api.removeRole).toHaveBeenCalledWith(guildId, discord.alpha, ROLE);
  });

  it("attribution par l'executor : rôle existant sans permission seulement, alerte staff dès 200 rôles", async () => {
    await lib.decideTowerSeasonAnnouncement({ decision: "approve", ...key, clickerDiscordId: APPROVER, now: NOW });
    const alphaAward = await db.towerSeasonAward.findFirstOrThrow({ where: { communityId, userId: id("alpha") } });
    const role = { id: ROLE, name: "Champion de saison", position: 5, permissions: "0", managed: false };
    const filler = Array.from({ length: 199 }, (_, index) => ({ id: String(800000000000000100 + index), name: "Jeu " + index, position: 1, permissions: "0", managed: false }));
    const api = {
      listRoles: vi.fn(async () => ({ ok: true as const, data: { roles: [role, ...filler] } })),
      addRole: vi.fn(async () => ({ ok: true as const, data: { added: true as const } })),
      removeRole: vi.fn(),
    };
    const deadline = new Date(Date.now() + 5000);
    expect(await runner.runChampionRoleAction({ intent: "grant", awardId: alphaAward.id, communityId }, deadline, api, NOW)).toEqual({ ok: true, data: {} });
    expect(api.addRole).toHaveBeenCalledWith(guildId, discord.alpha, ROLE);
    expect(await db.notificationEvent.count({ where: { communityId, eventType: "ROLE_CAPACITY_ALERT" } })).toBe(1);

    // Rôle absent ou sensible : jamais créé ni attribué.
    api.addRole.mockClear();
    api.listRoles.mockResolvedValueOnce({ ok: true as const, data: { roles: filler } });
    expect((await runner.runChampionRoleAction({ intent: "grant", awardId: alphaAward.id, communityId }, deadline, api, NOW)).ok).toBe(false);
    api.listRoles.mockResolvedValueOnce({ ok: true as const, data: { roles: [{ ...role, permissions: "8" }] } });
    expect((await runner.runChampionRoleAction({ intent: "grant", awardId: alphaAward.id, communityId }, deadline, api, NOW)).ok).toBe(false);
    expect(api.addRole).not.toHaveBeenCalled();
    // Un 3e (non champion) n'obtient jamais le rôle.
    const third = await db.towerSeasonAward.findFirstOrThrow({ where: { communityId, userId: id("charlie") } });
    expect((await runner.runChampionRoleAction({ intent: "grant", awardId: third.id, communityId }, deadline, api, NOW)).ok).toBe(false);
  });

  it("garde de lancement : un podium S3 · 2026 n'est jamais proposé ni décidable", async () => {
    await db.towerSeasonAward.deleteMany({ where: { communityId } });
    const s3Start = new Date("2026-08-31T22:00:00Z");
    await db.towerSeasonAward.create({ data: { communityId, userId: id("delta"), seasonStartAt: s3Start, seasonName: "S3 · 2026", place: 1, awardedAt: NOW, expiresAt: S1_END } });
    expect(await lib.proposeTowerSeasonAnnouncements(NOW)).toEqual({ proposed: 0 });
    expect(await lib.decideTowerSeasonAnnouncement({ decision: "approve", communityId, seasonStartAt: s3Start, clickerDiscordId: APPROVER })).toBe("not_found");
    expect(await events()).toHaveLength(0);
  });
});
