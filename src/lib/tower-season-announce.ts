import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { scopedPrisma, scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { createNotificationEvent, enqueueDelivery, type NotificationDb } from "@/lib/notification-delivery";
import type { DeliveryResolver } from "@/lib/notification-executor";
import { normalizeSensitiveOperation } from "@/lib/sensitive-operation-log";
import { TOWER_AWARD_PLACES, TOWER_FIRST_AWARDED_SEASON_START } from "@/lib/tower-season-awards-rules";
import {
  announcementMessage, isTowerSeasonAnnounceEnabled, podiumTarget, proposalMessage, towerChampionRoleId, towerHallOfFameChannelId,
  towerSeasonApproverDiscordId, TOWER_SEASON_CHAMPION_ROLE_EVENT, TOWER_SEASON_PODIUM_ANNOUNCE_EVENT, TOWER_SEASON_PODIUM_PROPOSAL_EVENT,
  type PodiumKey, type PodiumWinner,
} from "@/lib/tower-season-announce-rules";

/**
 * Annonce du podium de saison et rôle « Champion de saison » (C050, PR 2), derrière
 * `TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED` (éteint par défaut).
 *
 * 1. Proposition : quand un podium est attribué (`TowerSeasonAward`) et que `announcedAt` est nul, un MP part à
 *    l'approbateur (`TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID`) par la file, UNE seule fois (événement à occurrence fixe),
 *    avec « Approuver » et « Refuser ». Sans réponse, rien n'est publié.
 * 2. Décision (bouton) : seul l'approbateur peut décider ; elle est inscrite au journal des opérations sensibles.
 *    Refus : rien n'est publié, ni rôle donné ; une approbation ultérieure est refusée. Approbation : `announcedAt` est
 *    posé UNE fois (dans la même transaction que la mise en file), puis l'annonce et l'attribution du rôle sont mises
 *    en file ; un second clic ne met rien en file.
 * 3. Toute écriture Discord passe par la file et l'executor (C093) : MP, annonce dans ⭐・hall-of-fame (lauréats
 *    mentionnés, aucun MP aux lauréats), rôle donné aux champions (rang 1, ex æquo compris) puis retiré à l'expiration
 *    du titre (fin de la saison suivante), sauf autre titre de champion encore valable.
 */

/** Les propositions ne remontent pas au-delà de 30 jours après l'attribution (jamais de MP pour un vieux podium). */
const PROPOSAL_WINDOW_MS = 30 * 24 * 60 * 60_000;
/** Le retrait du rôle est rattrapé pendant 30 jours après l'expiration du titre. */
const REVOKE_WINDOW_MS = 30 * 24 * 60 * 60_000;
const COMMUNITIES_PER_RUN = 100;

export const APPROVE_ACTION = "tower.season_announce_approve";
export const REFUSE_ACTION = "tower.season_announce_refuse";

const proposalSlot = (guildId: string, key: PodiumKey) => `${guildId}:ADMIN:hof-proposal:${podiumTarget(key)}`;
const announceSlot = (guildId: string, key: PodiumKey) => `${guildId}:ADMIN:hof-announce:${podiumTarget(key)}`;
const roleSlot = (guildId: string, awardId: string, intent: ChampionRoleIntent) => `${guildId}:ADMIN:hof-role:${awardId}:${intent}`;

export type ChampionRoleIntent = "grant" | "revoke";

function parseTarget(sourceId: string): PodiumKey | null {
  const match = /^([A-Za-z0-9_-]{1,64}):(\d{12,14})$/.exec(sourceId);
  if (!match) return null;
  const seasonStartAt = new Date(Number(match[2]));
  return Number.isFinite(seasonStartAt.getTime()) ? { communityId: match[1], seasonStartAt } : null;
}

async function activeTowerCommunities() {
  return prisma.community.findMany({
    where: { status: "ACTIVE", towerChallengesEnabled: true, discordGuildId: { not: null } },
    orderBy: { id: "asc" }, take: COMMUNITIES_PER_RUN, select: { id: true, discordGuildId: true },
  });
}

async function communityGuild(communityId: string): Promise<string | null> {
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { status: true, towerChallengesEnabled: true, discordGuildId: true } });
  return community?.status === "ACTIVE" && community.towerChallengesEnabled && community.discordGuildId ? community.discordGuildId : null;
}

async function isRefused(key: PodiumKey, db: Pick<typeof prisma, "sensitiveOperationLog"> = prisma): Promise<boolean> {
  const row = await db.sensitiveOperationLog.findFirst({ where: { action: REFUSE_ACTION, target: podiumTarget(key) }, select: { id: true } });
  return row !== null;
}

async function podiumWinners(key: PodiumKey) {
  const scopedDb = scopedPrisma({ communityIds: [key.communityId], includesDefault: false });
  const rows = await scopedDb.towerSeasonAward.findMany({
    where: { communityId: key.communityId, seasonStartAt: key.seasonStartAt, place: { gte: 1, lte: TOWER_AWARD_PLACES } },
    orderBy: [{ place: "asc" }, { userId: "asc" }],
    select: { id: true, place: true, seasonName: true, floors: true, announcedAt: true, user: { select: { discordName: true, discordId: true } } },
  });
  const winners: PodiumWinner[] = rows.map(row => ({ place: row.place, displayName: row.user.discordName, discordId: row.user.discordId, floors: row.floors }));
  return { rows, winners, seasonName: rows[0]?.seasonName ?? null };
}

async function enqueueProposal(guildId: string, key: PodiumKey, approverId: string, db?: NotificationDb) {
  const event = await createNotificationEvent({
    communityId: key.communityId, category: "ADMIN", eventType: TOWER_SEASON_PODIUM_PROPOSAL_EVENT, sourceId: podiumTarget(key),
  }, db);
  await enqueueDelivery({
    eventId: event.id, channel: "DISCORD_DM", transport: "BOT", operation: "SEND",
    recipientKey: `discord:${approverId}`, targetSlot: proposalSlot(guildId, key),
  }, db);
}

/**
 * Met en file la proposition d'annonce de chaque podium récent non encore décidé (cron `notification-executor`, après
 * l'attribution). Rejouable : l'événement a une occurrence fixe, donc un seul MP par podium, jamais deux.
 */
export async function proposeTowerSeasonAnnouncements(current = new Date()): Promise<{ proposed: number }> {
  const summary = { proposed: 0 };
  const approverId = towerSeasonApproverDiscordId();
  if (!isTowerSeasonAnnounceEnabled() || !approverId) return summary;
  for (const community of await activeTowerCommunities()) {
    const scopedDb = scopedPrisma({ communityIds: [community.id], includesDefault: false });
    const seasons = await scopedDb.towerSeasonAward.findMany({
      where: {
        communityId: community.id, announcedAt: null, seasonStartAt: { gte: TOWER_FIRST_AWARDED_SEASON_START },
        awardedAt: { gt: new Date(current.getTime() - PROPOSAL_WINDOW_MS) },
      },
      distinct: ["seasonStartAt"], select: { seasonStartAt: true },
    });
    for (const { seasonStartAt } of seasons) {
      const key = { communityId: community.id, seasonStartAt };
      if (await isRefused(key)) continue;
      try {
        await enqueueProposal(community.discordGuildId!, key, approverId);
        summary.proposed++;
      } catch (error) {
        logger.error("tower:annonce-podium", error, { communityId: community.id });
      }
    }
  }
  return summary;
}

/** Met en file le retrait du rôle des champions dont le titre a expiré (une fois par titre). */
export async function sweepExpiredChampionRoles(current = new Date()): Promise<{ queued: number }> {
  const summary = { queued: 0 };
  if (!isTowerSeasonAnnounceEnabled() || !towerChampionRoleId()) return summary;
  for (const community of await activeTowerCommunities()) {
    const scopedDb = scopedPrisma({ communityIds: [community.id], includesDefault: false });
    const expired = await scopedDb.towerSeasonAward.findMany({
      where: {
        communityId: community.id, place: 1, announcedAt: { not: null }, seasonStartAt: { gte: TOWER_FIRST_AWARDED_SEASON_START },
        expiresAt: { lte: current, gt: new Date(current.getTime() - REVOKE_WINDOW_MS) },
      },
      select: { id: true },
    });
    for (const award of expired) {
      try {
        await enqueueChampionRole(community.discordGuildId!, community.id, award.id, "revoke");
        summary.queued++;
      } catch (error) {
        logger.error("tower:role-champion", error, { communityId: community.id });
      }
    }
  }
  return summary;
}

async function enqueueChampionRole(guildId: string, communityId: string, awardId: string, intent: ChampionRoleIntent, db?: NotificationDb) {
  const event = await createNotificationEvent({
    communityId, category: "ADMIN", eventType: TOWER_SEASON_CHAMPION_ROLE_EVENT, sourceId: awardId, occurrence: intent,
  }, db);
  await enqueueDelivery({
    eventId: event.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND",
    recipientKey: `award:${awardId}`, targetSlot: roleSlot(guildId, awardId, intent),
  }, db);
}

export type TowerSeasonDecisionResult = "approved" | "refused" | "already_decided" | "forbidden" | "unavailable" | "not_found";

/**
 * Décision de l'approbateur sur un podium (bouton du MP). Seul `TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID` peut décider.
 * Sérialisée par un verrou sur les lignes du podium : deux clics simultanés ne mettent jamais deux annonces en file.
 */
export async function decideTowerSeasonAnnouncement(input: {
  decision: "approve" | "refuse"; communityId: string; seasonStartAt: Date; clickerDiscordId: string; now?: Date;
}): Promise<TowerSeasonDecisionResult> {
  if (!isTowerSeasonAnnounceEnabled()) return "unavailable";
  const approverId = towerSeasonApproverDiscordId();
  if (!approverId) return "unavailable";
  if (input.clickerDiscordId !== approverId) return "forbidden";
  const guildId = await communityGuild(input.communityId);
  if (!guildId) return "unavailable";
  const key: PodiumKey = { communityId: input.communityId, seasonStartAt: input.seasonStartAt };
  const now = input.now ?? new Date();
  const actor = await prisma.user.findUnique({ where: { discordId: approverId }, select: { id: true } });
  return prisma.$transaction(async tx => {
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [input.communityId], includesDefault: false });
    const rows = await scopedDb.$queryRaw<{ id: string; place: number; announcedAt: Date | null }[]>`
      SELECT id, place, "announcedAt" FROM "TowerSeasonAward"
      WHERE "communityId" = ${input.communityId} AND "seasonStartAt" = ${input.seasonStartAt}
        AND "seasonStartAt" >= ${TOWER_FIRST_AWARDED_SEASON_START}
      ORDER BY id FOR UPDATE
    `;
    if (!rows.length) return "not_found" as const;
    if (rows.some(row => row.announcedAt !== null) || await isRefused(key, tx)) return "already_decided" as const;
    const log = (action: typeof APPROVE_ACTION | typeof REFUSE_ACTION, outcome: string) => tx.sensitiveOperationLog.create({
      data: normalizeSensitiveOperation({ actorId: actor?.id ?? null, action, outcome, communityId: input.communityId, target: podiumTarget(key) }),
    });
    if (input.decision === "refuse") {
      await log(REFUSE_ACTION, "refused");
      return "refused" as const;
    }
    await scopedDb.towerSeasonAward.updateMany({
      where: { communityId: input.communityId, seasonStartAt: input.seasonStartAt, announcedAt: null },
      data: { announcedAt: now },
    });
    await log(APPROVE_ACTION, "approved");
    const event = await createNotificationEvent({
      communityId: input.communityId, category: "ADMIN", eventType: TOWER_SEASON_PODIUM_ANNOUNCE_EVENT, sourceId: podiumTarget(key),
    }, tx);
    await enqueueDelivery({
      eventId: event.id, channel: "DISCORD_CHANNEL", transport: "BOT", operation: "SEND", recipientKey: "channel", targetSlot: announceSlot(guildId, key),
    }, tx);
    if (towerChampionRoleId()) {
      for (const row of rows.filter(candidate => candidate.place === 1)) await enqueueChampionRole(guildId, input.communityId, row.id, "grant", tx);
    }
    return "approved" as const;
  }, { timeout: 10000, maxWait: 2000 });
}

/** `configuration_unavailable` est réessayé : un salon ou un rôle configuré après l'approbation n'empêche pas la publication. */
const NOT_ELIGIBLE = (reason: "expired" | "not_configured" | "configuration_unavailable" | "unresolvable") => ({ eligible: false as const, reason });

/** MP de proposition à l'approbateur : relu juste avant l'envoi (podium encore non décidé). */
export const towerSeasonProposalResolver: DeliveryResolver = {
  async resolve({ event, delivery }) {
    if (event.category !== "ADMIN" || event.eventType !== TOWER_SEASON_PODIUM_PROPOSAL_EVENT || !event.communityId) return NOT_ELIGIBLE("unresolvable");
    const key = parseTarget(event.sourceId);
    if (!key || key.communityId !== event.communityId) return NOT_ELIGIBLE("unresolvable");
    const approverId = towerSeasonApproverDiscordId();
    if (!isTowerSeasonAnnounceEnabled() || !approverId) return NOT_ELIGIBLE("not_configured");
    const guildId = await communityGuild(key.communityId);
    if (!guildId) return NOT_ELIGIBLE("expired");
    if (delivery.operation !== "SEND" || delivery.channel !== "DISCORD_DM" || delivery.transport !== "BOT"
      || delivery.recipientKey !== `discord:${approverId}` || delivery.targetSlot !== proposalSlot(guildId, key)) return NOT_ELIGIBLE("unresolvable");
    const { rows, winners, seasonName } = await podiumWinners(key);
    if (!rows.length || !seasonName || rows.some(row => row.announcedAt !== null) || await isRefused(key)) return NOT_ELIGIBLE("expired");
    const message = proposalMessage(seasonName, winners, key);
    return { eligible: true, action: { kind: "send_direct_message", userId: approverId, message } };
  },
};

/** Annonce publique dans ⭐・hall-of-fame, seulement après approbation (`announcedAt` posé). */
export const towerSeasonAnnounceResolver: DeliveryResolver = {
  async resolve({ event, delivery }) {
    if (event.category !== "ADMIN" || event.eventType !== TOWER_SEASON_PODIUM_ANNOUNCE_EVENT || !event.communityId) return NOT_ELIGIBLE("unresolvable");
    const key = parseTarget(event.sourceId);
    if (!key || key.communityId !== event.communityId) return NOT_ELIGIBLE("unresolvable");
    if (!isTowerSeasonAnnounceEnabled()) return NOT_ELIGIBLE("not_configured");
    const channelId = towerHallOfFameChannelId();
    if (!channelId) return NOT_ELIGIBLE("configuration_unavailable");
    const guildId = await communityGuild(key.communityId);
    if (!guildId) return NOT_ELIGIBLE("expired");
    if (delivery.operation !== "SEND" || delivery.channel !== "DISCORD_CHANNEL" || delivery.transport !== "BOT"
      || delivery.recipientKey !== "channel" || delivery.targetSlot !== announceSlot(guildId, key)) return NOT_ELIGIBLE("unresolvable");
    const { rows, winners, seasonName } = await podiumWinners(key);
    if (!rows.length || !seasonName || rows.some(row => row.announcedAt === null) || await isRefused(key)) return NOT_ELIGIBLE("expired");
    return { eligible: true, action: { kind: "send_channel_message_verified", channelId, guildId, message: announcementMessage(seasonName, winners) } };
  },
};

/** Attribution ou retrait du rôle « Champion de saison » d'UN lauréat de rang 1, après approbation du podium. */
export const towerSeasonChampionRoleResolver: DeliveryResolver = {
  async resolve({ event, delivery, now }) {
    if (event.category !== "ADMIN" || event.eventType !== TOWER_SEASON_CHAMPION_ROLE_EVENT || !event.communityId) return NOT_ELIGIBLE("unresolvable");
    const intent = z.enum(["grant", "revoke"]).safeParse(event.occurrence);
    if (!intent.success) return NOT_ELIGIBLE("unresolvable");
    if (!isTowerSeasonAnnounceEnabled()) return NOT_ELIGIBLE("not_configured");
    if (!towerChampionRoleId()) return NOT_ELIGIBLE("configuration_unavailable");
    const guildId = await communityGuild(event.communityId);
    if (!guildId) return NOT_ELIGIBLE("expired");
    if (delivery.operation !== "SEND" || delivery.channel !== "DISCORD_CHANNEL" || delivery.transport !== "BOT"
      || delivery.recipientKey !== `award:${event.sourceId}` || delivery.targetSlot !== roleSlot(guildId, event.sourceId, intent.data)) return NOT_ELIGIBLE("unresolvable");
    const scopedDb = scopedPrisma({ communityIds: [event.communityId], includesDefault: false });
    const award = await scopedDb.towerSeasonAward.findFirst({
      where: { id: event.sourceId, communityId: event.communityId }, select: { place: true, announcedAt: true, expiresAt: true },
    });
    if (!award || award.place !== 1 || award.announcedAt === null) return NOT_ELIGIBLE("expired");
    const expired = award.expiresAt.getTime() <= now.getTime();
    if ((intent.data === "grant") === expired) return NOT_ELIGIBLE("expired");
    return { eligible: true, action: { kind: "sync_champion_role", intent: intent.data, awardId: event.sourceId, communityId: event.communityId } };
  },
};
