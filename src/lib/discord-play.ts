import { prisma } from "@/lib/prisma";
import { scopedPrismaForCommunity, scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";
import { payableDayMinutes, payableHours } from "@/lib/steam-play-xp-rules";
import { payPlayHours } from "@/lib/steam-play-xp";
import { claimPartyMission } from "@/lib/party-mission";
import {
  DISCORD_PENDING_NAMES_MAX, DISCORD_PLAY_RETENTION_DAYS, DISCORD_VOICE_EVENING_MAX_BREAK_MIN, DISCORD_VOICE_RETENTION_DAYS,
  addSpan, gameNameKey, isDiscordPlayEnabled, readSpans,
} from "@/lib/discord-play-rules";
import type { DetectedDiscordParty, PlayedSpan } from "@/lib/discord-play-tracker";

/**
 * R12 / R03 hors soirée : écritures et lectures. Toute écriture revérifie l'accord et la qualité de membre DANS sa transaction
 * (verrou partagé sur `User`) : après un retrait, plus rien n'entre, même si la mémoire du bot est en retard.
 */
type Env = Record<string, string | undefined>;
const DAY_MS = 86_400_000;

const activeMember = { memberships: { some: { status: "ACTIVE" as const, community: { status: "ACTIVE" as const } } } };

/** Comptes Discord suivis : accord donné ET membre actif d'au moins un serveur actif. */
export async function loadConsentedDiscordIds(): Promise<string[]> {
  const users = await prisma.user.findMany({ where: { discordPlayEnabled: true, ...activeMember }, select: { discordId: true } });
  return users.map(u => u.discordId);
}

export async function loadIgnoredGameKeys(): Promise<Set<string>> {
  const rows = await prisma.discordGameName.findMany({ where: { status: "IGNORED" }, select: { nameKey: true } });
  return new Set(rows.map(r => r.nameKey));
}

export async function communityForGuild(guildId: string, env: Env = process.env): Promise<string | null> {
  const community = await prisma.community.findFirst({ where: { discordGuildId: guildId, status: "ACTIVE" }, select: { id: true } });
  if (community) return community.id;
  if (guildId !== env.DISCORD_BOT_GUILD_ID?.trim()) return null;
  return (await prisma.community.findFirst({ where: { slug: "default", discordGuildId: null, status: "ACTIVE" }, select: { id: true } }))?.id ?? null;
}

/**
 * Relie un nom affiché au catalogue : un seul jeu de même nom (sans casse, accents ni ponctuation) = reconnu ; sinon le nom
 * attend la décision d'un admin. `null` : nom vide, ou file d'attente pleine (rien n'est alors gardé).
 */
export async function resolveGameName(name: string) {
  const nameKey = gameNameKey(name);
  if (!nameKey) return null;
  const known = await prisma.discordGameName.findUnique({ where: { nameKey } });
  if (known) return known;
  const games = await prisma.game.findMany({ select: { id: true, name: true } });
  const matches = games.filter(g => gameNameKey(g.name) === nameKey);
  const gameId = matches.length === 1 ? matches[0].id : null;
  if (!gameId && await prisma.discordGameName.count({ where: { status: "PENDING" } }) >= DISCORD_PENDING_NAMES_MAX) return null;
  await prisma.discordGameName.createMany({ data: [{ nameKey, name, gameId, status: gameId ? "APPROVED" : "PENDING" }], skipDuplicates: true });
  return prisma.discordGameName.findUnique({ where: { nameKey } });
}

/** Découpe une période en jours civils Europe/Paris, en minutes entières depuis l'époque Unix. */
export function splitByParisDay(from: number, to: number): { dayKey: string; from: number; to: number }[] {
  const out: { dayKey: string; from: number; to: number }[] = [];
  for (let minute = Math.floor(from / 60_000); minute < Math.floor(to / 60_000); minute++) {
    const dayKey = getTowerParisDayKey(new Date(minute * 60_000));
    const last = out[out.length - 1];
    if (last?.dayKey === dayKey) last.to = minute + 1;
    else out.push({ dayKey, from: minute, to: minute + 1 });
  }
  return out;
}

/** Accord toujours donné et membre actif : verrou partagé jusqu'à la fin de la transaction (le retrait attend). */
async function stillConsents(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], userId: string, communityId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE "id" = ${userId} AND "discordPlayEnabled" FOR SHARE`;
  if (rows.length === 0) return false;
  return Boolean(await tx.membership.findFirst({ where: { userId, communityId, status: "ACTIVE" }, select: { id: true } }));
}

/**
 * Enregistre une période de jeu affiché et règle les heures complètes (jeu reconnu seulement). Même compteur, même barème, même
 * plafond et même clé de gain que Steam : le temps déjà compté par Steam ne l'est pas une seconde fois. Retourne les heures payées.
 */
export async function recordDiscordSpan(span: PlayedSpan, env: Env = process.env): Promise<number> {
  const communityId = await communityForGuild(span.guildId, env);
  if (!communityId) return 0;
  const user = await prisma.user.findUnique({ where: { discordId: span.discordId }, select: { id: true } });
  if (!user) return 0;
  const game = await resolveGameName(span.gameName);
  if (!game || game.status === "IGNORED") return 0;
  const userId = user.id;
  let paid = 0;
  for (const day of splitByParisDay(span.from, span.to)) {
    const startedAt = new Date(day.from * 60_000);
    const endedAt = new Date(day.to * 60_000);
    const due = await prisma.$transaction(async tx => {
      if (!await stillConsents(tx, userId, communityId)) return null;
      const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
      // Périodes contiguës du même jeu : une seule ligne (début, fin).
      const extended = await scopedDb.discordPlayInterval.updateMany({
        where: { communityId, userId, gameName: game.name, endedAt: startedAt }, data: { endedAt },
      });
      if (extended.count === 0) await scopedDb.discordPlayInterval.createMany({ data: [{ communityId, userId, gameName: game.name, startedAt, endedAt }], skipDuplicates: true });
      if (game.status !== "APPROVED") return null;
      const key = { communityId_userId_dayKey: { communityId, userId, dayKey: day.dayKey } };
      await scopedDb.steamPlayDay.createMany({ data: [{ communityId, userId, dayKey: day.dayKey }], skipDuplicates: true });
      await tx.$queryRaw`SELECT "userId" FROM "SteamPlayDay" WHERE "communityId" = ${communityId} AND "userId" = ${userId} AND "dayKey" = ${day.dayKey} FOR UPDATE`;
      const row = await scopedDb.steamPlayDay.findUniqueOrThrow({ where: key });
      const discordSpans = addSpan(readSpans(row.discordSpans), day.from, day.to);
      await scopedDb.steamPlayDay.update({ where: key, data: { discordSpans } });
      return { paidHours: row.paidHours, hours: payableHours(payableDayMinutes({ ...row, discordSpans })) };
    });
    if (due) paid += await payPlayHours(userId, communityId, day.dayKey, due.paidHours, due.hours);
  }
  return paid;
}

/**
 * Partie (`gameName`) ou « en vocal ensemble » (`gameName` nul) détectée. Rejouable : la même partie, revue plus longue, met à
 * jour sa ligne. Aucune XP. Seule une partie sur un jeu reconnu compte pour la mission « avec des potes » (et l'affinité, à la
 * lecture).
 */
export async function recordDiscordVoice(party: Omit<DetectedDiscordParty, "gameName"> & { gameName: string | null }, env: Env = process.env): Promise<boolean> {
  const communityId = await communityForGuild(party.guildId, env);
  if (!communityId) return false;
  const game = party.gameName === null ? null : await resolveGameName(party.gameName);
  if (party.gameName !== null && (!game || game.status === "IGNORED")) return false;
  const gameName = game?.name ?? null;
  const users = await prisma.user.findMany({ where: { discordId: { in: party.discordIds } }, select: { id: true } });
  const { startedAt, endedAt } = party;
  const userIds = await prisma.$transaction(async tx => {
    const ids: string[] = [];
    for (const id of users.map(u => u.id).sort()) if (await stillConsents(tx, id, communityId)) ids.push(id);
    if (ids.length < 2) return [];
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const same = await scopedDb.discordVoiceEntry.findFirst({
      where: { communityId, gameName, startedAt: { lte: endedAt }, endedAt: { gte: startedAt }, members: { some: { userId: { in: ids } } } },
    });
    let entryId: string;
    if (same) {
      entryId = same.id;
      await scopedDb.discordVoiceEntry.update({
        where: { id: entryId },
        data: { startedAt: startedAt < same.startedAt ? startedAt : same.startedAt, endedAt: endedAt > same.endedAt ? endedAt : same.endedAt },
      });
    } else {
      // Une seule soirée vocale pour les jeux enchaînés : au moins deux des mêmes personnes, coupure courte.
      const gap = DISCORD_VOICE_EVENING_MAX_BREAK_MIN * 60_000;
      const near = await scopedDb.discordVoiceEntry.findMany({
        where: { communityId, startedAt: { lte: new Date(endedAt.getTime() + gap) }, endedAt: { gte: new Date(startedAt.getTime() - gap) } },
        select: { eveningId: true, members: { where: { userId: { in: ids } }, select: { userId: true } } },
        orderBy: { endedAt: "desc" },
      });
      const eveningId = near.find(e => e.members.length >= 2)?.eveningId ?? crypto.randomUUID();
      entryId = (await scopedDb.discordVoiceEntry.create({ data: { communityId, eveningId, gameName, startedAt, endedAt } })).id;
    }
    await scopedDb.discordVoiceMember.createMany({ data: ids.map(userId => ({ communityId, entryId, userId })), skipDuplicates: true });
    return ids;
  });
  if (userIds.length >= 2 && game?.status === "APPROVED" && game.gameId) {
    for (const userId of userIds) await claimPartyMission("discord-party", userId, communityId, getTowerParisDayKey(startedAt), { gameId: game.gameId }, endedAt);
  }
  return userIds.length >= 2;
}

/** Jours (Europe/Paris) où les deux ont fait une partie vocale sur un jeu reconnu (affinité). Vide, interrupteur éteint. */
export async function discordPartyDays(communityId: string, userA: string, userB: string, env: Env = process.env): Promise<string[]> {
  if (!isDiscordPlayEnabled(env)) return [];
  const approved = await prisma.discordGameName.findMany({ where: { status: "APPROVED" }, select: { name: true } });
  const scopedDb = scopedPrismaForCommunity(communityId);
  const entries = await scopedDb.discordVoiceEntry.findMany({
    where: {
      communityId, gameName: { in: approved.map(a => a.name) },
      AND: [{ members: { some: { userId: userA } } }, { members: { some: { userId: userB } } }],
    },
    select: { startedAt: true },
  });
  return [...new Set(entries.map(e => getTowerParisDayKey(e.startedAt)))];
}

export type VoiceEveningSouvenir = { eveningId: string; startedAt: Date; games: { gameName: string | null; startedAt: Date; endedAt: Date }[] };

/** Les dernières soirées vocales d'UNE personne (ses propres lignes seulement, sans les noms des autres). */
export async function myVoiceEvenings(userId: string, limit = 5): Promise<VoiceEveningSouvenir[]> {
  const communities = await prisma.community.findMany({ select: { id: true } });
  const rows = (await Promise.all(communities.map(({ id }) => {
    const scopedDb = scopedPrismaForCommunity(id);
    return scopedDb.discordVoiceEntry.findMany({
      where: { communityId: id, members: { some: { userId } } },
      select: { eveningId: true, gameName: true, startedAt: true, endedAt: true },
      orderBy: { startedAt: "desc" }, take: limit * 5,
    });
  }))).flat().sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const evenings = new Map<string, VoiceEveningSouvenir>();
  for (const { eveningId, ...game } of rows) {
    const evening = evenings.get(eveningId) ?? { eveningId, startedAt: game.startedAt, games: [] };
    evening.games.push(game);
    evenings.set(eveningId, evening);
  }
  return [...evenings.values()].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).slice(0, limit);
}

/** Retrait de l'accord : efface tout ce qui vient de Discord pour cette personne. L'XP déjà gagnée reste. */
export async function deleteDiscordPlayData(userId: string): Promise<void> {
  for (const { id: communityId } of await prisma.community.findMany({ select: { id: true } })) {
    const scopedDb = scopedPrismaForCommunity(communityId);
    await scopedDb.discordPlayInterval.deleteMany({ where: { communityId, userId } });
    await scopedDb.discordVoiceMember.deleteMany({ where: { communityId, userId } });
    // Une « partie » à une seule personne n'en est plus une.
    const entries = await scopedDb.discordVoiceEntry.findMany({ where: { communityId }, select: { id: true, _count: { select: { members: true } } } });
    await scopedDb.discordVoiceEntry.deleteMany({ where: { communityId, id: { in: entries.filter(e => e._count.members < 2).map(e => e.id) } } });
    await scopedDb.steamPlayDay.updateMany({ where: { communityId, userId }, data: { discordSpans: [] } });
  }
}

/** Nom écarté par un admin (éditeur de code, etc.) : ce qui en avait été gardé est effacé. */
export async function forgetGameName(name: string): Promise<void> {
  for (const { id: communityId } of await prisma.community.findMany({ select: { id: true } })) {
    const scopedDb = scopedPrismaForCommunity(communityId);
    await scopedDb.discordPlayInterval.deleteMany({ where: { communityId, gameName: name } });
    await scopedDb.discordVoiceEntry.deleteMany({ where: { communityId, gameName: name } });
  }
}

/** Purge (30 jours pour les périodes et les compteurs de missions, 365 jours pour les soirées vocales). */
export async function purgeDiscordPlay(now: Date = new Date()): Promise<number> {
  let count = 0;
  const playCutoff = new Date(now.getTime() - DISCORD_PLAY_RETENTION_DAYS * DAY_MS);
  const voiceCutoff = new Date(now.getTime() - DISCORD_VOICE_RETENTION_DAYS * DAY_MS);
  for (const { id: communityId } of await prisma.community.findMany({ select: { id: true } })) {
    const scopedDb = scopedPrismaForCommunity(communityId);
    count += (await scopedDb.discordPlayInterval.deleteMany({ where: { communityId, endedAt: { lt: playCutoff } } })).count;
    count += (await scopedDb.discordVoiceEntry.deleteMany({ where: { communityId, endedAt: { lt: voiceCutoff } } })).count;
    count += (await scopedDb.partyMissionClaim.deleteMany({ where: { communityId, dayKey: { lt: getTowerParisDayKey(playCutoff) } } })).count;
  }
  return count;
}
