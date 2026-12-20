import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { scopedPrismaForCommunity, scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { getDefaultCommunityId } from "@/lib/default-community";
import { awardXp } from "@/lib/xp-actions";
import { getGamePlaytimeMinutes, STEAM_ACTIVITY_CALL_TIMEOUT_MS } from "@/lib/steam";
import { getPlayersGames, type PlayerGame } from "@/lib/steam-now-playing";
import {
  STEAM_PLAY_CHECK_INTERVAL_MIN,
  STEAM_PLAY_MAX_TRACKED_GAMES,
  computeSampleCredit,
  hourXp,
  isSteamPlayXpEnabled,
  payableHours,
  payableMinutes,
  steamPlayDayKey,
} from "@/lib/steam-play-xp-rules";

/**
 * XP gagnée en jouant sur Steam (R01, E05, R05, R06) — interrupteur `STEAM_PLAY_XP_ENABLED` (exactement `true`, éteint par défaut :
 * aucun appel Steam, aucune écriture, aucun gain). Réutilise le passage du cron `steam-library-sync` : aucun nouveau cron.
 *
 * À chaque passage, pour les seuls joueurs qui ont activé l'option ET dont le profil Steam est public, le jeu en cours
 * (`GetPlayerSummaries`, appel partagé avec « En jeu maintenant ») ajoute le temps écoulé depuis l'échantillon précédent au
 * compteur du jour Paris (règles : `steam-play-xp-rules.ts`). Règlement par heure complète via `awardXp` (motif `STEAM_PLAY`,
 * `sourceId` = `<jour>:h<k>`) : le ledger rend un rejeu du cron sans effet.
 *
 * Recoupement : le temps compté est borné par l'écart `playtime_forever` du jeu observé depuis son premier échantillon du jour ;
 * si Steam n'a rien enregistré, rien n'est payé. Steam met `playtime_forever` à jour surtout à la fermeture du jeu : une heure
 * peut donc être payée après la partie. Limites assumées : un jeu ouvert en AFK reste indétectable (au mieux borné par le
 * plafond de continuité de 4 h) ; un jeu lancé puis fermé entre deux passages (moins de 15 min) peut ne jamais être vu.
 */
export const STEAM_PLAY_REASON = "STEAM_PLAY" as const;

export interface SteamPlayXpResult {
  enabled: boolean;
  eligible: number;
  sampled: number;
  hoursPaid: number;
  errors: number;
}

const OFF: SteamPlayXpResult = { enabled: false, eligible: 0, sampled: 0, hoursPaid: 0, errors: 0 };

type Baselines = Record<string, number>;

function readBaselines(value: Prisma.JsonValue | undefined): Baselines {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Baselines = {};
  for (const [key, v] of Object.entries(value)) if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
  return out;
}

const callOptions = () => ({ signal: AbortSignal.timeout(STEAM_ACTIVITY_CALL_TIMEOUT_MS) });

interface DayRow {
  dayKey: string; minutes: number; lastSampleAt: Date | null; lastGame: string | null; lastAppId: number | null;
  streakStartedAt: Date | null; paidHours: number; playtimeBaselines: Prisma.JsonValue; playtimeDeltaMinutes: number | null;
  playtimeCheckedAt: Date | null;
}

async function processUser(
  user: { id: string; steamId64: string }, game: PlayerGame | null, now: Date, communityId: string,
): Promise<number> {
  const dayKey = steamPlayDayKey(now);
  const scopedDb = scopedPrismaForCommunity(communityId);
  const latest = (await scopedDb.steamPlayDay.findFirst({ where: { communityId, userId: user.id }, orderBy: { dayKey: "desc" } })) as DayRow | null;
  if (!game && (!latest || latest.lastGame === null)) return 0; // rien à écrire : pas en jeu avant, pas en jeu maintenant

  // Appels Steam hors transaction : base du jour pour un nouveau jeu, puis recoupement quand une heure est en attente.
  const today = latest && latest.dayKey === dayKey ? latest : null;
  const baselines = readBaselines(today?.playtimeBaselines);
  let newBaseline: { appid: string; minutes: number } | null = null;
  if (game?.appid && baselines[String(game.appid)] === undefined && Object.keys(baselines).length < STEAM_PLAY_MAX_TRACKED_GAMES) {
    const base = await getGamePlaytimeMinutes(user.steamId64, game.appid, callOptions());
    if (base.ok) newBaseline = { appid: String(game.appid), minutes: base.minutes };
  }
  let delta: { value: number | null; checkedAt: Date } | null = null;
  const pending = today !== null && today.minutes >= (today.paidHours + 1) * 60 && today.paidHours < 6;
  const stale = !today?.playtimeCheckedAt || now.getTime() - today.playtimeCheckedAt.getTime() >= STEAM_PLAY_CHECK_INTERVAL_MIN * 60_000;
  if (pending && stale && Object.keys(baselines).length > 0) {
    let total = 0;
    let known = true;
    for (const [appid, base] of Object.entries(baselines)) {
      const current = await getGamePlaytimeMinutes(user.steamId64, Number(appid), callOptions());
      if (!current.ok) { known = false; break; }
      total += Math.max(0, current.minutes - base);
    }
    delta = { value: known ? total : null, checkedAt: now };
  }

  const paidUpTo = await prisma.$transaction(async (tx) => {
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    await scopedDb.steamPlayDay.createMany({ data: [{ communityId, userId: user.id, dayKey }], skipDuplicates: true });
    await tx.$queryRaw`SELECT "userId" FROM "SteamPlayDay" WHERE "communityId" = ${communityId} AND "userId" = ${user.id} AND "dayKey" = ${dayKey} FOR UPDATE`;
    const row = (await scopedDb.steamPlayDay.findUniqueOrThrow({ where: { communityId_userId_dayKey: { communityId, userId: user.id, dayKey } } })) as DayRow;
    // Le dernier échantillon peut dater de la veille : la continuité et l'écart se calculent toujours sur la ligne la plus récente.
    const previous = row.lastSampleAt ? row : latest;
    const sameGame = Boolean(game && previous?.lastGame && previous.lastGame === game.name && previous.lastAppId === game.appid);
    const data: Prisma.SteamPlayDayUncheckedUpdateInput = {};
    if (!game) {
      Object.assign(data, { lastGame: null, lastAppId: null, streakStartedAt: null, lastSampleAt: now });
    } else {
      const sample = computeSampleCredit({ now, lastSampleAt: previous?.lastSampleAt ?? null, sameGame, streakStartedAt: previous?.streakStartedAt ?? null });
      Object.assign(data, {
        minutes: row.minutes + sample.creditMinutes, lastGame: game.name.slice(0, 200), lastAppId: game.appid,
        streakStartedAt: sample.streakStartedAt, lastSampleAt: now,
      });
    }
    const merged = { ...readBaselines(row.playtimeBaselines), ...(newBaseline && readBaselines(row.playtimeBaselines)[newBaseline.appid] === undefined ? { [newBaseline.appid]: newBaseline.minutes } : {}) };
    if (JSON.stringify(merged) !== JSON.stringify(readBaselines(row.playtimeBaselines))) data.playtimeBaselines = merged;
    if (delta) Object.assign(data, { playtimeDeltaMinutes: delta.value, playtimeCheckedAt: delta.checkedAt });
    await scopedDb.steamPlayDay.update({ where: { communityId_userId_dayKey: { communityId, userId: user.id, dayKey } }, data });
    const minutes = typeof data.minutes === "number" ? data.minutes : row.minutes;
    const deltaMinutes = delta ? delta.value : row.playtimeDeltaMinutes;
    return { hours: payableHours(payableMinutes(minutes, deltaMinutes)), paidHours: row.paidHours };
  });

  let paid = 0;
  for (let k = paidUpTo.paidHours + 1; k <= paidUpTo.hours; k += 1) {
    const result = await awardXp(user.id, communityId, STEAM_PLAY_REASON, `${dayKey}:h${k}`, hourXp(k), { applyStreak: false });
    if (result.awarded) paid += 1;
    // Même refusée (plafond glissant, déjà payée), l'heure est close : jamais de repaiement ni de blocage des suivantes.
    await scopedDb.steamPlayDay.updateMany({ where: { communityId, userId: user.id, dayKey, paidHours: { lt: k } }, data: { paidHours: k } });
  }
  return paid;
}

/**
 * Appelé par `steam-library-sync`. Ne lève JAMAIS : une erreur par joueur est journalisée (`persistServerError` + `logger.error`)
 * sans arrêter les autres. `sharedGames` : lecture `GetPlayerSummaries` déjà lancée pour « En jeu maintenant » (aucun appel de plus).
 */
export async function recordSteamPlayAndAward(
  users: ReadonlyArray<{ id: string; steamId64: string | null }>,
  sharedGames?: Promise<Map<string, PlayerGame | null>>,
  now: Date = new Date(),
): Promise<SteamPlayXpResult> {
  if (!isSteamPlayXpEnabled()) return OFF;
  try {
    const linked = users.filter((u): u is { id: string; steamId64: string } => Boolean(u.steamId64));
    if (linked.length === 0) return { ...OFF, enabled: true };
    const optedIn = await prisma.user.findMany({
      where: { id: { in: linked.map((u) => u.id) }, steamPlayXpEnabled: true, steamPublic: true, steamId64: { not: null } },
      select: { id: true, steamId64: true },
    });
    const eligible = optedIn.filter((u): u is { id: string; steamId64: string } => Boolean(u.steamId64));
    if (eligible.length === 0) return { ...OFF, enabled: true };

    const games = sharedGames ? await sharedGames : await getPlayersGames(eligible.map((u) => u.steamId64), callOptions());
    const communityId = await getDefaultCommunityId();
    const result: SteamPlayXpResult = { enabled: true, eligible: eligible.length, sampled: 0, hoursPaid: 0, errors: 0 };
    for (const user of eligible) {
      if (!games.has(user.steamId64)) continue; // absent de la réponse : jamais interprété comme « pas en jeu »
      try {
        result.hoursPaid += await processUser(user, games.get(user.steamId64) ?? null, now, communityId);
        result.sampled += 1;
      } catch (error) {
        result.errors += 1;
        persistServerError("cron:steam-library-sync", error, { route: "cron/steam-library-sync", code: "steam-play-xp" });
        logger.error("steam-play-xp", error, { userId: user.id });
      }
    }
    return result;
  } catch (error) {
    persistServerError("cron:steam-library-sync", error, { route: "cron/steam-library-sync", code: "steam-play-xp" });
    logger.error("steam-play-xp", error);
    return { ...OFF, enabled: true, errors: 1 };
  }
}

/** Purge des compteurs journaliers anciens (`monthly-tasks`). */
export async function purgeSteamPlayDays(now: Date = new Date(), days = 30): Promise<number> {
  const cutoff = steamPlayDayKey(new Date(now.getTime() - days * 86_400_000));
  const scopedDb = scopedPrismaForCommunity(await getDefaultCommunityId());
  const result = await scopedDb.steamPlayDay.deleteMany({ where: { dayKey: { lt: cutoff } } });
  return result.count;
}
