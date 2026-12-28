import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { scopedPrismaForCommunity, scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { awardXp } from "@/lib/xp-actions";
import { grantDailyPlayBooster, runTcgHook } from "@/lib/tcg/booster-service";
import { trackMissionProgress } from "@/lib/missions/hooks";
import { getGamePlaytimeMinutes, STEAM_ACTIVITY_CALL_TIMEOUT_MS } from "@/lib/steam";
import { getPlayersGames, type PlayerGame } from "@/lib/steam-now-playing";
import {
  STEAM_PLAY_CHECK_INTERVAL_MIN,
  STEAM_PARTY_MAX_PER_DAY,
  STEAM_PLAY_MAX_TRACKED_GAMES,
  XP_STEAM_PARTY_BONUS,
  detectParties,
  partySourceId,
  partySourcePrefix,
  type PartySample,
  computeSampleCredit,
  hourXp,
  isSteamPlayXpEnabled,
  payableHours,
  payableDayMinutes,
  discordExtraMinutes,
  steamPlayDayKey,
} from "@/lib/steam-play-xp-rules";
import { addSpan, readSpans } from "@/lib/discord-play-rules";
import { claimPartyMission } from "@/lib/party-mission";

/**
 * XP gagnée en jouant sur Steam (R01, E05, R05, R06) — interrupteur `STEAM_PLAY_XP_ENABLED` (exactement `true`, éteint par défaut :
 * aucun appel Steam, aucune écriture, aucun gain). Réutilise le passage du cron `steam-library-sync` : aucun nouveau cron.
 *
 * À chaque passage, pour les seuls joueurs qui ont activé l'option ET dont le profil Steam est public, le jeu en cours
 * (`GetPlayerSummaries`, appel partagé avec « En jeu maintenant ») ajoute le temps écoulé depuis l'échantillon précédent au
 * compteur du jour Paris (règles : `steam-play-xp-rules.ts`). Règlement par heure complète via `awardXp` (motif `STEAM_PLAY`,
 * `sourceId` = `<jour>:h<k>`) : le ledger rend un rejeu du cron sans effet.
 *
 * Communautés : chaque communauté ACTIVE dont le joueur est membre ACTIF est créditée à part (compteur, plafond du jour, parties,
 * missions, booster du jour). Aucune n'est privilégiée ; la clé unique du ledger inclut la communauté.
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
  /** R02 : parties détectées à ce passage et bonus effectivement versés. */
  parties: number;
  partyBonusPaid: number;
  errors: number;
}

const OFF: SteamPlayXpResult = { enabled: false, eligible: 0, sampled: 0, hoursPaid: 0, parties: 0, partyBonusPaid: 0, errors: 0 };

type Baselines = Record<string, number>;

function readBaselines(value: Prisma.JsonValue | undefined): Baselines {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Baselines = {};
  for (const [key, v] of Object.entries(value)) if (typeof v === "number" && Number.isFinite(v)) out[key] = v;
  return out;
}

const callOptions = () => ({ signal: AbortSignal.timeout(STEAM_ACTIVITY_CALL_TIMEOUT_MS) });

type PlaytimeReader = (steamId64: string, appid: number) => ReturnType<typeof getGamePlaytimeMinutes>;

/** Un seul appel Steam par joueur et par jeu à chaque passage, quel que soit le nombre de communautés. */
function playtimeReader(): PlaytimeReader {
  const seen = new Map<string, ReturnType<typeof getGamePlaytimeMinutes>>();
  return (steamId64, appid) => {
    const key = `${steamId64}:${appid}`;
    const value = seen.get(key) ?? getGamePlaytimeMinutes(steamId64, appid, callOptions());
    seen.set(key, value);
    return value;
  };
}

interface DayRow {
  dayKey: string; minutes: number; lastSampleAt: Date | null; lastGame: string | null; lastAppId: number | null;
  streakStartedAt: Date | null; paidHours: number; playtimeBaselines: Prisma.JsonValue; playtimeDeltaMinutes: number | null;
  playtimeCheckedAt: Date | null; steamSpans: Prisma.JsonValue; discordSpans: Prisma.JsonValue;
}

async function processUser(
  user: { id: string; steamId64: string }, game: PlayerGame | null, now: Date, communityId: string, playtime: PlaytimeReader,
): Promise<number> {
  const dayKey = steamPlayDayKey(now);
  const scopedDb = scopedPrismaForCommunity(communityId);
  // Dernière ligne échantillonnée par Steam (une ligne créée par la seule présence Discord ne casse pas la continuité).
  const latest = (await scopedDb.steamPlayDay.findFirst({ where: { communityId, userId: user.id, lastSampleAt: { not: null } }, orderBy: { dayKey: "desc" } })) as DayRow | null;
  if (!game && (!latest || latest.lastGame === null)) return 0; // rien à écrire : pas en jeu avant, pas en jeu maintenant

  // Appels Steam hors transaction : base du jour pour un nouveau jeu, puis recoupement quand une heure est en attente.
  const today = latest && latest.dayKey === dayKey ? latest : null;
  const baselines = readBaselines(today?.playtimeBaselines);
  let newBaseline: { appid: string; minutes: number } | null = null;
  if (game?.appid && baselines[String(game.appid)] === undefined && Object.keys(baselines).length < STEAM_PLAY_MAX_TRACKED_GAMES) {
    const base = await playtime(user.steamId64, game.appid);
    if (base.ok) newBaseline = { appid: String(game.appid), minutes: base.minutes };
  }
  let delta: { value: number | null; checkedAt: Date } | null = null;
  const pending = today !== null && today.minutes + discordExtraMinutes(today) >= (today.paidHours + 1) * 60 && today.paidHours < 6;
  const stale = !today?.playtimeCheckedAt || now.getTime() - today.playtimeCheckedAt.getTime() >= STEAM_PLAY_CHECK_INTERVAL_MIN * 60_000;
  if (pending && stale && Object.keys(baselines).length > 0) {
    let total = 0;
    let known = true;
    for (const [appid, base] of Object.entries(baselines)) {
      const current = await playtime(user.steamId64, Number(appid));
      if (!current.ok) { known = false; break; }
      total += Math.max(0, current.minutes - base);
    }
    delta = { value: known ? total : null, checkedAt: now };
  }

  let creditedMinutes = 0;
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
      creditedMinutes = sample.creditMinutes;
      // R12 : la période comptée par Steam est gardée pour que Discord ne la compte pas une seconde fois.
      const end = Math.floor(now.getTime() / 60_000);
      if (sample.creditMinutes > 0) data.steamSpans = addSpan(readSpans(row.steamSpans), end - sample.creditMinutes, end);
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
    const playtimeDeltaMinutes = delta ? delta.value : row.playtimeDeltaMinutes;
    const steamSpans = data.steamSpans ?? row.steamSpans;
    return { hours: payableHours(payableDayMinutes({ ...row, minutes, playtimeDeltaMinutes, steamSpans })), paidHours: row.paidHours };
  });

  // R08 : les minutes créditées par CET échantillon (déjà écrites) alimentent la mission « jouer N minutes sur Steam ». Jamais bloquant.
  if (creditedMinutes > 0) await trackMissionProgress("steam-minutes", user.id, communityId, "STEAM_PLAY_MINUTES", creditedMinutes, now);

  return payPlayHours(user.id, communityId, dayKey, paidUpTo.paidHours, paidUpTo.hours);
}

/** Règle les heures complètes pas encore réglées (Steam et Discord : même motif, même `sourceId`, donc un seul paiement par rang). */
export async function payPlayHours(userId: string, communityId: string, dayKey: string, paidHours: number, hours: number): Promise<number> {
  const scopedDb = scopedPrismaForCommunity(communityId);
  let paid = 0;
  for (let k = paidHours + 1; k <= hours; k += 1) {
    const result = await awardXp(userId, communityId, STEAM_PLAY_REASON, `${dayKey}:h${k}`, hourXp(k), { applyStreak: false });
    if (result.awarded) paid += 1;
    // Même refusée (plafond glissant, déjà payée), l'heure est close : jamais de repaiement ni de blocage des suivantes.
    await scopedDb.steamPlayDay.updateMany({ where: { communityId, userId, dayKey, paidHours: { lt: k } }, data: { paidHours: k } });
  }
  return paid;
}

/**
 * R02 « Partie détectée », communauté par communauté : parmi les joueurs de CE passage (option activée, profil public, membre ACTIF de la communauté), ceux qui
 * jouent au même jeu au même moment forment une partie. Représentation : aucune table, la partie EST le gain du ledger
 * (`XpEvent` motif `STEAM_PLAY`, `sourceId` = `party:<jour Paris>:<appid>`, unique par communauté, joueur, motif et source), donc
 * un rejeu du cron ne paie rien deux fois. Plafond : `STEAM_PARTY_MAX_PER_DAY` parties par joueur et par jour (comptées par préfixe
 * de `sourceId`) ; le filet glissant de `awardXp` (8 gains STEAM_PLAY par 24 h) couvre heures et parties. Sans bonus de série.
 */
async function awardParties(samples: PartySample[], now: Date, communityId: string): Promise<{ parties: number; paid: number }> {
  const parties = detectParties(samples, now);
  if (parties.length === 0) return { parties: 0, paid: 0 };
  const scopedDb = scopedPrismaForCommunity(communityId);
  const dayKey = steamPlayDayKey(now);
  let paid = 0;
  for (const party of parties) {
    const sourceId = partySourceId(dayKey, party.appid);
    for (const userId of party.userIds) {
      if (await scopedDb.xpEvent.findFirst({ where: { communityId, userId, reason: STEAM_PLAY_REASON, sourceId }, select: { id: true } })) continue;
      const today = await scopedDb.xpEvent.count({ where: { communityId, userId, reason: STEAM_PLAY_REASON, sourceId: { startsWith: partySourcePrefix(dayKey) } } });
      if (today >= STEAM_PARTY_MAX_PER_DAY) continue;
      const result = await awardXp(userId, communityId, STEAM_PLAY_REASON, sourceId, XP_STEAM_PARTY_BONUS, { applyStreak: false });
      if (result.awarded) {
        paid += 1;
        // R08 : une partie NOUVELLEMENT créditée (jamais sur un rejeu : le ledger l'a déjà) compte pour la mission « partie détectée ».
        await claimPartyMission("steam-party", userId, communityId, dayKey, { steamAppId: party.appid }, now);
      }
    }
  }
  return { parties: parties.length, paid };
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
    // R06 : SEULS les joueurs qui ont activé le réglage, au profil public ET membres ACTIFS d'au moins une communauté ACTIVE sont lus,
    // comptés (R01) et rapprochés (R02). Les autres ne sont ni échantillonnés, ni payés, ni pris en compte dans une partie.
    const optedIn = await prisma.user.findMany({
      where: {
        id: { in: linked.map((u) => u.id) }, steamPlayXpEnabled: true, steamPublic: true, steamId64: { not: null },
        memberships: { some: { status: "ACTIVE", community: { status: "ACTIVE" } } },
      },
      select: {
        id: true, steamId64: true,
        memberships: { where: { status: "ACTIVE", community: { status: "ACTIVE" } }, select: { communityId: true }, orderBy: { communityId: "asc" } },
      },
    });
    const eligible = optedIn.flatMap((u) => (u.steamId64 ? [{ ...u, steamId64: u.steamId64 }] : []));
    if (eligible.length === 0) return { ...OFF, enabled: true };

    const games = sharedGames ? await sharedGames : await getPlayersGames(eligible.map((u) => u.steamId64), callOptions());
    const result: SteamPlayXpResult = { enabled: true, eligible: eligible.length, sampled: 0, hoursPaid: 0, parties: 0, partyBonusPaid: 0, errors: 0 };
    const playtime = playtimeReader();
    const partySamples = new Map<string, PartySample[]>(); // par communauté
    for (const user of eligible) {
      if (!games.has(user.steamId64)) continue; // absent de la réponse : jamais interprété comme « pas en jeu »
      const game = games.get(user.steamId64) ?? null;
      let sampled = false;
      for (const { communityId } of user.memberships) {
        try {
          result.hoursPaid += await processUser(user, game, now, communityId, playtime);
          sampled = true;
          // T04 : du temps Steam compté aujourd'hui = « jour joué » du TCG (sans effet si TCG_ENABLED est éteint ; jamais bloquant).
          await runTcgHook("daily-play-steam", false, () => grantDailyPlayBooster(user.id, communityId, "STEAM", now));
          const samples = partySamples.get(communityId) ?? [];
          samples.push({ userId: user.id, appid: game?.appid ?? null, observedAt: now });
          partySamples.set(communityId, samples);
        } catch (error) {
          result.errors += 1;
          persistServerError("cron:steam-library-sync", error, { route: "cron/steam-library-sync", code: "steam-play-xp" });
          logger.error("steam-play-xp", error, { userId: user.id, communityId });
        }
      }
      if (sampled) result.sampled += 1;
    }
    for (const [communityId, samples] of partySamples) {
      try {
        const party = await awardParties(samples, now, communityId);
        result.parties += party.parties;
        result.partyBonusPaid += party.paid;
      } catch (error) {
        result.errors += 1;
        persistServerError("cron:steam-library-sync", error, { route: "cron/steam-library-sync", code: "steam-party-xp" });
        logger.error("steam-party-xp", error, { communityId });
      }
    }
    return result;
  } catch (error) {
    persistServerError("cron:steam-library-sync", error, { route: "cron/steam-library-sync", code: "steam-play-xp" });
    logger.error("steam-play-xp", error);
    return { ...OFF, enabled: true, errors: 1 };
  }
}

/** Purge des compteurs journaliers anciens (`monthly-tasks`), dans toutes les communautés, actives ou non. */
export async function purgeSteamPlayDays(now: Date = new Date(), days = 30): Promise<number> {
  const cutoff = steamPlayDayKey(new Date(now.getTime() - days * 86_400_000));
  let count = 0;
  for (const { id } of await prisma.community.findMany({ select: { id: true } })) {
    const scopedDb = scopedPrismaForCommunity(id);
    count += (await scopedDb.steamPlayDay.deleteMany({ where: { dayKey: { lt: cutoff } } })).count;
  }
  return count;
}
