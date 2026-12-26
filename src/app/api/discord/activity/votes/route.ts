import { externalSignal } from "@/lib/external-timeout";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { accessibleSessionWhere } from "@/lib/session-access";
import { sessionVisibilityEnabled } from "@/lib/session-visibility";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { scopedPrismaForCommunity } from "@/lib/community-scoped-client";
import { prisma } from "@/lib/prisma";
import { wallClockNow } from "@/lib/wallclock";
import { isReadOnlyMode, pauseResponse } from "@/lib/read-only";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const disabled = () => process.env.DISCORD_GAME_VOTE_ACTIVITY_ENABLED !== "true";
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function context(request: Request) {
  if (disabled()) return null;
  const accessToken = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!accessToken || accessToken.length > 4096) return null;
  const identityResponse = await fetch("https://discord.com/api/users/@me", { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", signal: externalSignal() });
  if (!identityResponse.ok) return null;
  const identity: unknown = await identityResponse.json();
  const discordId = typeof identity === "object" && identity !== null && "id" in identity && typeof identity.id === "string" ? identity.id : "";
  if (!discordId) return null;
  const user = await prisma.user.findUnique({ where: { discordId }, select: { id: true } });
  if (!user) return null;
  const userId = user.id;
  const communityId = await resolveActiveCommunityId(userId);
  if (!communityId) return null;
  const membership = await prisma.membership.findFirst({ where: { userId, communityId, status: "ACTIVE" }, select: { id: true } });
  return membership ? { userId, communityId } : null;
}

export async function GET(request: Request) {
  const actor = await context(request);
  if (!actor) return json({ error: "unavailable" }, disabled() ? 404 : 401);
  const instanceId = request.headers.get("x-discord-activity-instance")?.slice(0, 100);
  if (!instanceId) return json({ error: "missing_activity" }, 400);
  const scopedDb = scopedPrismaForCommunity(actor.communityId);
  const session = await todaySession(scopedDb, actor.userId);
  // Même réponse si aucune soirée existe ou si elle est inaccessible.
  if (!session) return json({ games: [], selectedGameId: null, todaySession: null });
  const voteInstanceId = sessionVoteInstanceId(actor.communityId, instanceId, session.id);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  if (!isReadOnlyMode()) await scopedDb.discordActivityGameVote.deleteMany({ where: { updatedAt: { lt: since } } });
  const games = await prisma.game.findMany({ where: { isCoop: true }, select: { id: true, name: true, coverUrl: true }, orderBy: { name: "asc" }, take: 40 });
  const votes = await scopedDb.discordActivityGameVote.groupBy({ by: ["gameId"], where: { instanceId: voteInstanceId, updatedAt: { gte: since } }, _count: { _all: true } });
  const counts = new Map(votes.map((vote) => [vote.gameId, vote._count._all]));
  const own = await scopedDb.discordActivityGameVote.findFirst({ where: { instanceId: voteInstanceId, userId: actor.userId, updatedAt: { gte: since } }, select: { gameId: true } });
  return json({ games: games.map((game) => ({ ...game, votes: counts.get(game.id) ?? 0 })), selectedGameId: own?.gameId ?? null, todaySession: session });
}

/**
 * C099 — « la soirée du jour » affichée en tête de l'Activity, avant les jeux à
 * voter. Une seule soirée : la première du jour (horloge murale de Paris, même
 * convention que `Session.date`) encore ouverte au vote ou planifiée. Les
 * inscrits sont les places CONFIRMED quand la capacité est activée, sinon les
 * votants distincts du vote de jeu — la règle déjà utilisée pour les résultats
 * (docs/SESSION_PLACES.md). Aucune écriture, aucune donnée d'une autre communauté.
 */
function sessionVoteInstanceId(communityId: string, instanceId: string, sessionId: string) {
  // Clé stable de 64 caractères : aucune agrégation entre soirées ou communautés.
  return createHash("sha256").update(JSON.stringify([communityId, instanceId, sessionId])).digest("hex");
}

async function todaySession(scopedDb: ReturnType<typeof scopedPrismaForCommunity>, userId: string) {
  const now = wallClockNow();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const session = await scopedDb.session.findFirst({
    where: {
      status: { in: ["VOTING", "SCHEDULED"] },
      date: { gte: start, lt: new Date(start.getTime() + 24 * 60 * 60 * 1000) },
      AND: [sessionVisibilityEnabled()
        ? { OR: [{ visibility: "PUBLIC" }, accessibleSessionWhere(userId)] }
        : accessibleSessionWhere(userId)],
    },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    select: { id: true, name: true, date: true, decidedTime: true, attendanceCapacity: true, decidedGame: { select: { name: true } } },
  });
  if (!session) return null;
  const registeredPlayers = session.attendanceCapacity === null
    ? (await scopedDb.vote.findMany({ where: { proposal: { sessionId: session.id } }, select: { userId: true }, distinct: ["userId"] })).length
    : await scopedDb.sessionSeat.count({ where: { sessionId: session.id, status: "CONFIRMED" } });
  const time = session.decidedTime ?? session.date;
  return {
    id: session.id,
    title: session.name ?? "Soirée du jour",
    time: `${String(time.getUTCHours()).padStart(2, "0")}:${String(time.getUTCMinutes()).padStart(2, "0")}`,
    gameName: session.decidedGame?.name ?? null,
    registeredPlayers,
  };
}

export async function POST(request: Request) {
  const paused = pauseResponse();
  if (paused) return paused;
  const actor = await context(request);
  if (!actor) return json({ error: "unavailable" }, disabled() ? 404 : 401);
  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: "invalid_request" }, 400); }
  const gameId = typeof body === "object" && body !== null && "gameId" in body && typeof body.gameId === "string" ? body.gameId : "";
  if (!gameId || gameId.length > 100) return json({ error: "invalid_game" }, 400);
  const instanceId = request.headers.get("x-discord-activity-instance")?.slice(0, 100);
  if (!instanceId) return json({ error: "missing_activity" }, 400);
  const scopedDb = scopedPrismaForCommunity(actor.communityId);
  // Relire les droits à chaque vote ; un écran périmé ou un ID forgé ne peut pas voter.
  const sessionId = typeof body === "object" && body !== null && "sessionId" in body && typeof body.sessionId === "string" ? body.sessionId : "";
  const session = await todaySession(scopedDb, actor.userId);
  if (!session || session.id !== sessionId) return json({ error: "unavailable" }, 404);
  const game = await prisma.game.findFirst({ where: { id: gameId, isCoop: true }, select: { id: true } });
  if (!game) return json({ error: "invalid_game" }, 400);
  const voteInstanceId = sessionVoteInstanceId(actor.communityId, instanceId, session.id);
  await scopedDb.discordActivityGameVote.upsert({
    where: { instanceId_userId: { instanceId: voteInstanceId, userId: actor.userId } },
    create: { instanceId: voteInstanceId, communityId: actor.communityId, userId: actor.userId, gameId },
    update: { gameId },
  });
  return json({ ok: true });
}
