import { prisma } from "@/lib/prisma";

export const GAME_RANK_IMPORT_FLAG = "GAME_RANK_IMPORT_ENABLED";
export const isGameRankImportEnabled = () => process.env[GAME_RANK_IMPORT_FLAG] === "true";

type RankResult = { game: string; provider: string; rank: string; division?: string; points?: number; profileUrl?: string };
type RiotLeagueEntry = { queueType?: string; tier?: string; rank?: string; leaguePoints?: number };
type Json = Record<string, unknown>;

const API_TIMEOUT_MS = 8_000;
const GAME_NAMES: Record<string, string[]> = {
  league: ["league of legends", "league of legends (lol)", "lol"],
  tft: ["teamfight tactics", "teamfight tactics (tft)", "tft"],
  valorant: ["valorant"],
  cs2: ["counter-strike 2", "counter-strike 2 (cs2)", "cs2"],
  hypixel: ["minecraft", "hypixel"],
  steam: ["steam"],
};

async function getJson(url: string, headers: Record<string, string> = {}): Promise<Json> {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(API_TIMEOUT_MS), cache: "no-store" });
  if (!response.ok) throw new Error(`provider_http_${response.status}`);
  const body: unknown = await response.json();
  if (!body || typeof body !== "object") throw new Error("provider_invalid_json");
  return body as Json;
}

function text(value: unknown): string | undefined { return typeof value === "string" && value.length ? value : undefined; }
function integer(value: unknown): number | undefined { return typeof value === "number" && Number.isSafeInteger(value) ? value : undefined; }
function riotParts(value: string): [string, string] | null {
  const index = value.lastIndexOf("#");
  return index > 0 && index < value.length - 1 ? [value.slice(0, index), value.slice(index + 1)] : null;
}

async function riotRanks(riotId: string): Promise<RankResult[]> {
  const accountKey = process.env.RIOT_LOL_API_KEY;
  const parts = riotParts(riotId);
  if (!accountKey || !parts) return [];
  const routing = process.env.RIOT_ROUTING_REGION || "europe";
  const platform = process.env.RIOT_PLATFORM_REGION || "euw1";
  const account = await getJson(`https://${routing}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`, { "X-Riot-Token": accountKey });
  const puuid = text(account.puuid);
  if (!puuid) return [];
  const summoner = await getJson(`https://${platform}.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${encodeURIComponent(puuid)}`, { "X-Riot-Token": accountKey });
  const summonerId = text(summoner.id);
  if (!summonerId) return [];
  const lolKey = process.env.RIOT_LOL_API_KEY;
  const tftKey = process.env.RIOT_TFT_API_KEY;
  if (!lolKey && !tftKey) return [];
  const [lol, tft] = await Promise.all([
    lolKey ? getJson(`https://${platform}.api.riotgames.com/lol/league/v4/entries/by-summoner/${encodeURIComponent(summonerId)}`, { "X-Riot-Token": lolKey }) : Promise.resolve([]),
    tftKey ? getJson(`https://${platform}.api.riotgames.com/tft/league/v1/entries/by-summoner/${encodeURIComponent(summonerId)}`, { "X-Riot-Token": tftKey }) : Promise.resolve([]),
  ]).catch(() => [[], []] as unknown as [Json, Json]);
  const entries = (value: unknown): RiotLeagueEntry[] => Array.isArray(value) ? value as RiotLeagueEntry[] : [];
  const best = (rows: RiotLeagueEntry[]) => rows.find(row => row.queueType === "RANKED_SOLO_5x5") ?? rows[0];
  const lolEntry = best(entries(lol));
  const tftEntry = best(entries(tft));
  return [
    ...(lolEntry?.tier ? [{ game: "league", provider: "RIOT", rank: lolEntry.tier, division: lolEntry.rank, points: lolEntry.leaguePoints, profileUrl: "https://www.leagueoflegends.com/" }] : []),
    ...(tftEntry?.tier ? [{ game: "tft", provider: "RIOT", rank: tftEntry.tier, division: tftEntry.rank, points: tftEntry.leaguePoints, profileUrl: "https://teamfighttactics.leagueoflegends.com/" }] : []),
  ];
}

async function faceitRank(nickname: string): Promise<RankResult[]> {
  const key = process.env.FACEIT_API_KEY;
  if (!key) return [];
  const player = await getJson(`https://open.faceit.com/data/v4/players?nickname=${encodeURIComponent(nickname)}`, { Authorization: `Bearer ${key}` });
  const playerId = text(player.player_id);
  const games = player.games && typeof player.games === "object" ? player.games as Json : {};
  const cs2 = games.cs2 && typeof games.cs2 === "object" ? games.cs2 as Json : {};
  const level = integer(cs2.skill_level);
  if (!playerId || level === undefined) return [];
  return [{ game: "cs2", provider: "FACEIT", rank: `FACEIT ${level}`, points: integer(cs2.faceit_elo), profileUrl: `https://www.faceit.com/en/players/${encodeURIComponent(nickname)}` }];
}

async function hypixelRank(username: string): Promise<RankResult[]> {
  const key = process.env.HYPIXEL_API_KEY;
  if (!key) return [];
  const profile = await getJson(`https://api.minecraftservices.com/minecraft/profile/lookup/name/${encodeURIComponent(username)}`);
  const uuid = text(profile.id);
  if (!uuid) return [];
  const response = await getJson(`https://api.hypixel.net/v2/player?uuid=${encodeURIComponent(uuid)}`, { "API-Key": key });
  const player = response.player && typeof response.player === "object" ? response.player as Json : {};
  const rank = text(player.rank) ?? text(player.newPackageRank) ?? text(player.packageRank);
  return rank ? [{ game: "hypixel", provider: "HYPIXEL", rank, profileUrl: `https://plancke.io/hypixel/player/${encodeURIComponent(username)}` }] : [];
}

async function steamRank(steamId64: string): Promise<RankResult[]> {
  const key = process.env.STEAM_API_KEY;
  if (!key) return [];
  const result = await getJson(`https://api.steampowered.com/IPlayerService/GetSteamLevel/v1/?key=${encodeURIComponent(key)}&steamid=${encodeURIComponent(steamId64)}`);
  const level = integer((result.response as Json | undefined)?.player_level);
  return level === undefined ? [] : [{ game: "steam", provider: "STEAM", rank: `Niveau Steam ${level}`, points: level, profileUrl: `https://steamcommunity.com/profiles/${encodeURIComponent(steamId64)}` }];
}

export async function importRanksForUser(user: { id: string; riotId: string | null; faceitNickname: string | null; hypixelUsername: string | null; steamId64: string | null }) {
  if (!isGameRankImportEnabled()) return { imported: 0, skipped: "disabled" as const };
  const jobs = await Promise.allSettled([
    user.riotId ? riotRanks(user.riotId) : Promise.resolve([]),
    user.faceitNickname ? faceitRank(user.faceitNickname) : Promise.resolve([]),
    user.hypixelUsername ? hypixelRank(user.hypixelUsername) : Promise.resolve([]),
    user.steamId64 ? steamRank(user.steamId64) : Promise.resolve([]),
  ]);
  const results = jobs.flatMap(job => job.status === "fulfilled" ? job.value : []);
  let imported = 0;
  for (const result of results) {
    const { game: gameKey, ...rankData } = result;
    const names = GAME_NAMES[gameKey] ?? [];
    const game = await prisma.game.findFirst({ where: { name: { in: names, mode: "insensitive" } }, select: { id: true } });
    if (!game) continue;
    await prisma.userGameRank.upsert({
      where: { userId_gameId_provider: { userId: user.id, gameId: game.id, provider: result.provider } },
      create: { userId: user.id, gameId: game.id, ...rankData, fetchedAt: new Date() },
      update: { rank: result.rank, division: result.division ?? null, points: result.points ?? null, profileUrl: result.profileUrl ?? null, fetchedAt: new Date() },
    });
    imported += 1;
  }
  return { imported, skipped: null };
}

export function formatImportedRank(rank: Pick<RankResult, "rank" | "division" | "points">) {
  return [rank.rank, rank.division, rank.points === undefined ? null : `${rank.points} LP`].filter(Boolean).join(" · ");
}
