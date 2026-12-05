import "server-only";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { getGlobalAchievementPercentages, getSteamAchievementSchema, STEAM_ACTIVITY_CALL_TIMEOUT_MS } from "@/lib/steam";
import type { SteamAchievementEntry } from "@/lib/tower-steam-achievement-rules";

// Cache Steam « succès » (PR 1/3) : même principe que `Game.igdbDetails`/`igdbDetailsFetchedAt` — jamais d'appel à
// `GetSchemaForGame`/`GetGlobalAchievementPercentagesForApp` à chaque attribution, seulement si le cache est absent
// ou périmé. Table globale `TowerSteamAchievementCache` (pas de communityId : catalogue Steam, pas une donnée collective).
export const TOWER_STEAM_ACHIEVEMENT_CACHE_FRESHNESS_MS = 24 * 60 * 60 * 1000;

/** Fusionne le schéma (nom/description) et les taux mondiaux par `apiname` ; un succès sans taux connu est ignoré (jamais 0 % inventé). */
function mergeSchemaAndPercentages(
  schema: readonly { apiname: string; name: string; description: string }[],
  percentages: readonly { apiname: string; percent: number }[],
): SteamAchievementEntry[] {
  const percentByName = new Map(percentages.map((entry) => [entry.apiname, entry.percent]));
  return schema.flatMap((entry) => {
    const percent = percentByName.get(entry.apiname);
    return percent === undefined ? [] : [{ apiname: entry.apiname, name: entry.name, description: entry.description, percent }];
  });
}

async function fetchFreshCatalogue(appid: number): Promise<SteamAchievementEntry[]> {
  const signal = AbortSignal.timeout(STEAM_ACTIVITY_CALL_TIMEOUT_MS);
  const schema = await getSteamAchievementSchema(appid, { signal });
  const percentages = await getGlobalAchievementPercentages(appid, { signal: AbortSignal.timeout(STEAM_ACTIVITY_CALL_TIMEOUT_MS) });
  return mergeSchemaAndPercentages(schema, percentages);
}

/**
 * Catalogue des succès d'un jeu (nom, description, taux mondial), avec cache de 24 h. En cas d'échec Steam,
 * retombe sur un cache périmé s'il existe (mieux qu'aucun défi succès), sinon `null` (aucun appel ne bloque
 * l'attribution : l'appelant doit alors simplement ne pas proposer de défi succès pour ce jeu).
 */
export async function getCachedSteamAchievementCatalogue(appid: number, now: Date): Promise<SteamAchievementEntry[] | null> {
  const cached = await prisma.towerSteamAchievementCache.findUnique({ where: { appId: appid } });
  const fresh = cached && now.getTime() - cached.fetchedAt.getTime() < TOWER_STEAM_ACHIEVEMENT_CACHE_FRESHNESS_MS;
  if (fresh) return cached.achievements as unknown as SteamAchievementEntry[];
  try {
    const achievements = await fetchFreshCatalogue(appid);
    await prisma.towerSteamAchievementCache.upsert({
      where: { appId: appid },
      create: { appId: appid, achievements, fetchedAt: now },
      update: { achievements, fetchedAt: now },
    });
    return achievements;
  } catch (error) {
    logger.warn("tower:steam-succes-cache", "Schéma Steam indisponible, repli sur le cache s'il existe.", {
      appid, errorType: error instanceof Error ? error.name : "inconnue",
    });
    return cached ? (cached.achievements as unknown as SteamAchievementEntry[]) : null;
  }
}
