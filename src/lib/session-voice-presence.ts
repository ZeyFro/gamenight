import { getEffectiveAdminDiscordIds } from "@/lib/admin-revocation";
import type { VoiceInterval } from "./discord-voice-presence";
import { prisma } from "@/lib/prisma";
import { getSessionAccessRole } from "@/lib/session-access";
import { findActiveMembership, hasCommunityRole } from "@/lib/community-access";
import { isAdminUser } from "@/lib/admin-rules";
import { isCommunityIsolationEnabled } from "@/lib/community-isolation";
import { statsCommunityIdForSession } from "@/lib/community-stats";
import { toWallClock, wallClockNow } from "@/lib/wallclock";
import {
  finalizeVoiceIntervalAtCutoff,
  voiceCollectionCutoffForInterval,
  voiceCollectionEarliestSessionDate,
} from "./voice-presence-policy";
import { fenceSessionVoicePresenceLeasePreservingGap } from "./voice-presence-coordination";
import { isProfileVisibilityEnabled, profileVisibilityWhere } from "@/lib/profile-visibility";
import { detectVoiceParties, isVoicePartyEnabled } from "./voice-party";
import { isVoicePresenceEnabled, type SessionVoiceConfig } from "./session-voice-config";

export { sessionVoiceConfig } from "./session-voice-config";
export type { SessionVoiceConfig } from "./session-voice-config";

// `consentedAt` est un instant réel (comme `startedAt` des intervalles et le défaut `now()` du schéma), jamais une heure murale.
export async function grantSessionVoiceConsent(sessionId: string, userId: string, now = new Date()) {
  return prisma.$transaction(async tx => {
    const users = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "User" WHERE id = ${userId} FOR SHARE`;
    if (!users.length) return false;
    const sessions = await tx.$queryRaw<{ id: string; createdById: string; communityId: string | null }[]>`
      SELECT id, "createdById", "communityId" FROM "Session"
      WHERE id = ${sessionId} AND status = 'SCHEDULED'
        AND date >= ${voiceCollectionEarliestSessionDate(toWallClock(now))}
      FOR UPDATE
    `;
    const session = sessions[0];
    if (!session?.communityId) return false;

    if (session.createdById !== userId) {
      const invites = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "SessionInvite" WHERE "sessionId" = ${sessionId} AND "userId" = ${userId} AND status = 'ACTIVE' FOR SHARE
      `;
      if (!invites.length) return false;
    }

    if (isCommunityIsolationEnabled()) {
      const memberships = await tx.$queryRaw<{ userId: string }[]>`
        SELECT "userId" FROM "Membership" WHERE "communityId" = ${session.communityId} AND "userId" = ${userId} AND status = 'ACTIVE' FOR SHARE
      `;
      if (!memberships.length) return false;
    }

    await tx.sessionVoicePresenceConsent.upsert({
      where: { sessionId_userId: { sessionId, userId } },
      create: { sessionId, userId, consentedAt: now },
      update: {},
    });
    return true;
  });
}

export async function withdrawSessionVoiceConsent(sessionId: string, userId: string) {
  return prisma.$transaction(async tx => {
    const users = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    if (!users.length) return false;
    // Keep the lock order User → Session → Consent, matching grant/store and
    // the lease claim's Session lock, so a stale loaded target cannot win a
    // claim after this withdrawal commits.
    const sessions = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Session" WHERE id = ${sessionId} FOR UPDATE
    `;
    if (!sessions.length) return false;
    const consents = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "SessionVoicePresenceConsent" WHERE "sessionId" = ${sessionId} AND "userId" = ${userId} FOR UPDATE
    `;
    const consent = consents[0];
    if (!consent) return false;
    await tx.sessionVoicePresenceInterval.deleteMany({ where: { sessionId, userId } });
    await tx.sessionVoicePresenceConsent.delete({ where: { id: consent.id } });

    const now = wallClockNow();
    const realNow = new Date();
    const activeConsents = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "SessionVoicePresenceConsent"
      WHERE "sessionId" = ${sessionId}
        AND ("expiresAt" IS NULL OR "expiresAt" > ${realNow})
      LIMIT 1
      FOR SHARE
    `;
    if (!activeConsents.length) {
      // Fence a collector which was loaded before the last opt-in was removed.
      // Its in-memory Gateway events can no longer persist; normal polling
      // closes the socket after this durable state is observed. Preserve an
      // already open gap so a later consent + fresh snapshot can resolve it.
      await fenceSessionVoicePresenceLeasePreservingGap(tx, sessionId, now);
    }
    return true;
  });
}

export async function storeSessionVoiceInterval(config: SessionVoiceConfig | null, interval: VoiceInterval) {
  if (!config || !config.channelIds.includes(interval.channelId)) return false;
  if (!/^\d{17,20}$/.test(interval.memberKey) || !Number.isFinite(interval.startedAt) || !Number.isFinite(interval.endedAt) || interval.endedAt <= interval.startedAt) return false;
  if (Math.floor((interval.endedAt - interval.startedAt) / 1_000) < 1) return false;
  const usesDefaultGuildFallback = config.defaultGuildId === config.guildId;
  const communityGuildFilter = usesDefaultGuildFallback
    ? { OR: [{ discordGuildId: config.guildId }, { slug: "default", discordGuildId: null }] }
    : { discordGuildId: config.guildId };

  const wallStartedAt = toWallClock(new Date(interval.startedAt));
  const user = await prisma.user.findUnique({ where: { discordId: interval.memberKey }, select: { id: true } });
  if (!user) return false;
  const session = await prisma.session.findFirst({
    where: {
      id: config.sessionId,
      status: { in: ["SCHEDULED", "DONE"] },
      // Borne dure D7 : jamais plus de 12 h après Session.date, même sans clôture de la soirée.
      date: { lte: wallStartedAt, gte: voiceCollectionEarliestSessionDate(wallStartedAt) },
      community: { is: {
        ...communityGuildFilter,
        status: "ACTIVE",
        channelConfigs: { some: { category: "VOICE", discordChannelId: interval.channelId, enabled: true } },
      } },
      OR: [
        { createdById: user.id },
        { invites: { some: { userId: user.id, status: "ACTIVE" } } },
      ],
    },
    select: { id: true, communityId: true },
  });
  if (!session) return false;

  const startedAt = new Date(interval.startedAt);
  const isolationEnabled = isCommunityIsolationEnabled();
  return prisma.$transaction(async tx => {
    // Lock order: User → Session → Community/config/invite/membership → lease → consent.
    // Session end/cancel also locks Session before changing the durable control row.
    const users = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User" WHERE id = ${user.id} AND "discordId" = ${interval.memberKey} FOR SHARE
    `;
    if (!users.length) return false;

    const sessions = await tx.$queryRaw<{ id: string; createdById: string; communityId: string | null; status: string; date: Date }[]>`
      SELECT id, "createdById", "communityId", status, date FROM "Session"
      WHERE id = ${config.sessionId} AND status IN ('SCHEDULED', 'DONE') AND date <= ${wallStartedAt}
        AND date >= ${voiceCollectionEarliestSessionDate(wallStartedAt)}
      FOR SHARE
    `;
    const currentSession = sessions[0];
    if (!currentSession?.communityId) return false;

    const communities = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Community"
      WHERE id = ${currentSession.communityId}
        AND status = 'ACTIVE'
        AND (
          "discordGuildId" = ${config.guildId}
          OR ("slug" = 'default' AND "discordGuildId" IS NULL AND ${usesDefaultGuildFallback})
        )
      FOR SHARE
    `;
    if (!communities.length) return false;

    const voiceConfigs = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "CommunityChannelConfig"
      WHERE "communityId" = ${currentSession.communityId}
        AND category = 'VOICE' AND "discordChannelId" = ${interval.channelId} AND enabled = true
      FOR SHARE
    `;
    if (!voiceConfigs.length) return false;

    if (currentSession.createdById !== user.id) {
      const invites = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "SessionInvite"
        WHERE "sessionId" = ${currentSession.id} AND "userId" = ${user.id} AND status = 'ACTIVE'
        FOR SHARE
      `;
      if (!invites.length) return false;
    }

    if (isolationEnabled) {
      const memberships = await tx.$queryRaw<{ userId: string }[]>`
        SELECT "userId" FROM "Membership"
        WHERE "communityId" = ${currentSession.communityId} AND "userId" = ${user.id} AND status = 'ACTIVE'
        FOR SHARE
      `;
      if (!memberships.length) return false;
    }

    const controls = await tx.$queryRaw<{
      status: string; generation: number; leaseOwner: string | null; leaseExpiresAt: Date | null; stopAt: Date | null;
    }[]>`
      SELECT status::text AS status, "generation", "leaseOwner", "leaseExpiresAt", "stopAt"
      FROM "SessionVoicePresenceControl" WHERE "sessionId" = ${config.sessionId} FOR SHARE
    `;
    const control = controls[0];
    const now = wallClockNow();
    if (
      !control || control.leaseOwner !== config.workerId || control.generation !== config.generation ||
      !control.leaseExpiresAt || control.leaseExpiresAt <= now
    ) return false;
    const stopping = control.status === "STOP_REQUESTED" && control.stopAt !== null;
    if (control.status !== "ACTIVE" && !stopping) return false;
    if (currentSession.status !== "SCHEDULED" && !stopping) return false;
    if (stopping && startedAt >= control.stopAt!) return false;

    const consents = await tx.$queryRaw<{ id: string; consentedAt: Date }[]>`
      SELECT id, "consentedAt" FROM "SessionVoicePresenceConsent"
      WHERE "sessionId" = ${config.sessionId} AND "userId" = ${user.id}
      FOR SHARE
    `;
    const consent = consents[0];
    if (!consent || startedAt < consent.consentedAt) return false;

    const collectionCutoff = voiceCollectionCutoffForInterval(currentSession.date, interval.startedAt);
    const effective = finalizeVoiceIntervalAtCutoff({
      startedAt: interval.startedAt,
      endedAt: interval.endedAt,
      // Fin d'intervalle bornée par la clôture durable (stopAt) ET par la borne dure de 12 h après Session.date.
      cutoffAt: stopping
        ? new Date(Math.min(control.stopAt!.getTime(), collectionCutoff.getTime()))
        : collectionCutoff,
      partial: interval.partial === true,
    });
    if (!effective) return false;

    await tx.sessionVoicePresenceInterval.upsert({
      where: { sessionId_userId_channelId_startedAt: {
        sessionId: config.sessionId, userId: user.id, channelId: interval.channelId, startedAt: effective.startedAt,
      } },
      create: {
        sessionId: config.sessionId,
        userId: user.id,
        consentId: consent.id,
        channelId: interval.channelId,
        ...effective,
      },
      update: {
        consentId: consent.id,
        endedAt: effective.endedAt,
        durationSeconds: effective.durationSeconds,
        expiresAt: effective.expiresAt,
        partial: effective.partial,
      },
    });
    return true;
  });
}

export async function readSessionVoicePresence(sessionId: string, viewerId: string) {
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { createdById: true, communityId: true, status: true, date: true },
  });
  if (!session) return null;

  const viewer = await prisma.user.findUnique({ where: { id: viewerId }, select: { discordId: true, role: true } });
  const isSiteAdmin = !!viewer && isAdminUser(viewer, await getEffectiveAdminDiscordIds());
  const isCreator = session.createdById === viewerId;
  const membership = await findActiveMembership(viewerId, await statsCommunityIdForSession(session.communityId));
  const isCommunityAdmin = !!membership && hasCommunityRole(membership.role, "ADMIN");
  const isAdmin = isSiteAdmin || isCommunityAdmin;
  // Décision D6 : toute soirée est privée (créateur + invités ACTIFS). Sans accès à la soirée, rien n'est lisible,
  // admin de communauté ou de site compris ; les durées de tous ne sont lisibles que par le créateur et les admins
  // INVITÉS. Un invité non admin ne lit que ses propres durées. Le rôle d'invitation reste conservé pour qu'un admin
  // invité puisse donner son propre accord sans rendre consentables des soirées sans rapport.
  const accessRole = await getSessionAccessRole(viewerId, sessionId);
  if (!accessRole) return null;
  const canReadAll = isCreator || (isAdmin && accessRole === "guest");

  // Drapeau éteint : aucune requête sur les tables vocales (migrations éventuellement pas encore appliquées).
  if (!isVoicePresenceEnabled()) {
    return { enabled: false, consented: false, canWithdraw: false, canConsent: false, canReadAll, hasGaps: false, gapPeriods: [], entries: [] };
  }
  const ownConsent = await prisma.sessionVoicePresenceConsent.findUnique({
    where: { sessionId_userId: { sessionId, userId: viewerId } },
    select: { id: true, expiresAt: true },
  });
  // expiresAt = stopAt (instant réel) + 30 j : comparer à un instant réel, pas à l'heure murale.
  const now = new Date();
  // D7 : une soirée restée SCHEDULED au-delà de 12 h après sa date n'est plus collectée ; l'accord n'est plus actif
  // (il sera purgé 30 jours après cette borne par la rétention).
  const collectionOpen = session.status !== "SCHEDULED" || session.date >= voiceCollectionEarliestSessionDate(toWallClock(now));
  const consented = collectionOpen && !!ownConsent && (ownConsent.expiresAt === null || ownConsent.expiresAt > now);
  const intervalWhere = {
    sessionId,
    consentId: { not: null },
    expiresAt: { gt: now },
    ...(!canReadAll ? { userId: viewerId } : {}),
  };
  const totals = await prisma.sessionVoicePresenceInterval.groupBy({
    by: ["userId"],
    where: intervalWhere,
    _sum: { durationSeconds: true },
  });
  // Postgres n'a pas de max(boolean) : les personnes ayant au moins un intervalle partiel sont lues par un second regroupement.
  const partialRows = totals.length ? await prisma.sessionVoicePresenceInterval.groupBy({
    by: ["userId"],
    where: { ...intervalWhere, partial: true },
    _count: { _all: true },
  }) : [];
  const partialUserIds = new Set(partialRows.map(row => row.userId));
  const users = totals.length ? await prisma.user.findMany({
    where: { id: { in: totals.map(row => row.userId) } },
    select: { id: true, discordName: true },
  }) : [];
  const names = new Map(users.map(user => [user.id, user.discordName]));
  const control = await prisma.sessionVoicePresenceControl.findUnique({
    where: { sessionId },
    select: { stopAt: true },
  });
  const retentionExpired = control?.stopAt !== null && control?.stopAt !== undefined
    && control.stopAt.getTime() + 30 * 24 * 60 * 60_000 <= now.getTime();
  const gapRows = retentionExpired ? [] : await prisma.sessionVoicePresenceGap.findMany({
    where: { sessionId, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    orderBy: { startedAt: "asc" },
    select: { startedAt: true, resumedAt: true },
  });
  const gapPeriods = gapRows.map(gap => ({ startedAt: gap.startedAt, resumedAt: gap.resumedAt }));
  const parties = isVoicePartyEnabled()
    ? await readVoiceParties(sessionId, viewerId, await statsCommunityIdForSession(session.communityId), canReadAll, now)
    : undefined;
  return {
    ...(parties ? { parties } : {}),
    enabled: process.env.VOICE_PRESENCE_ENABLED === "true",
    consented,
    canWithdraw: !!ownConsent,
    canConsent: session.status === "SCHEDULED" && collectionOpen && (accessRole === "guest" || isCreator),
    canReadAll,
    hasGaps: gapPeriods.length > 0,
    gapPeriods,
    entries: totals
      .map(row => ({
        userId: row.userId,
        name: names.get(row.userId) ?? "Membre",
        durationSeconds: row._sum.durationSeconds ?? 0,
        partial: partialUserIds.has(row.userId),
      }))
      .sort((a, b) => b.durationSeconds - a.durationSeconds),
  };
}

/**
 * R03 : parties détectées (au moins 2 accords dans le même salon). Seuls comptent les membres ACTIFS du serveur dont l'accord
 * existe encore et, pour les autres que soi, dont le profil n'est pas masqué. Même visibilité que les durées : sans droit de
 * tout lire, on ne voit que ses propres parties, bornées à son temps de présence (début, durée, NOMBRE d'autres), jamais les noms. Lecture seule, aucune XP.
 */
async function readVoiceParties(sessionId: string, viewerId: string, communityId: string, canReadAll: boolean, now: Date) {
  const intervals = await prisma.sessionVoicePresenceInterval.findMany({
    where: {
      sessionId,
      consentId: { not: null },
      expiresAt: { gt: now },
      user: { is: {
        memberships: { some: { communityId, status: "ACTIVE" } },
        ...(isProfileVisibilityEnabled() ? { OR: [{ id: viewerId }, profileVisibilityWhere()] } : {}),
      } },
    },
    select: { userId: true, channelId: true, startedAt: true, endedAt: true },
  });
  const found = detectVoiceParties(intervals, canReadAll ? undefined : viewerId);
  const users = canReadAll && found.length ? await prisma.user.findMany({
    where: { id: { in: found.flatMap(party => party.userIds) } },
    select: { id: true, discordName: true },
  }) : [];
  const names = new Map(users.map(user => [user.id, user.discordName]));
  return found.map(({ startedAt, seconds, userIds }) => ({
    startedAt,
    seconds,
    players: userIds.length,
    names: canReadAll ? userIds.map(id => names.get(id) ?? "Membre").sort((a, b) => a.localeCompare(b, "fr")) : [],
  }));
}
