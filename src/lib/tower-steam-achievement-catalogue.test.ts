import { describe, expect, it, vi, beforeEach } from "vitest";

const findUnique = vi.fn();
const upsert = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { towerSteamAchievementCache: { findUnique: (...args: unknown[]) => findUnique(...args), upsert: (...args: unknown[]) => upsert(...args) } } }));

const getSteamAchievementSchema = vi.fn();
const getGlobalAchievementPercentages = vi.fn();
vi.mock("@/lib/steam", () => ({
  getSteamAchievementSchema: (...args: unknown[]) => getSteamAchievementSchema(...args),
  getGlobalAchievementPercentages: (...args: unknown[]) => getGlobalAchievementPercentages(...args),
  STEAM_ACTIVITY_CALL_TIMEOUT_MS: 6000,
}));

import { getCachedSteamAchievementCatalogue, TOWER_STEAM_ACHIEVEMENT_CACHE_FRESHNESS_MS } from "@/lib/tower-steam-achievement-catalogue";

describe("getCachedSteamAchievementCatalogue", () => {
  beforeEach(() => {
    findUnique.mockReset(); upsert.mockReset(); getSteamAchievementSchema.mockReset(); getGlobalAchievementPercentages.mockReset();
  });

  it("appelle Steam et met en cache quand rien n'est en base", async () => {
    findUnique.mockResolvedValue(null);
    getSteamAchievementSchema.mockResolvedValue([{ apiname: "A", name: "Succès A", description: "Fais A." }]);
    getGlobalAchievementPercentages.mockResolvedValue([{ apiname: "A", percent: 20 }]);
    const now = new Date("2026-12-04T10:00:00Z");
    const result = await getCachedSteamAchievementCatalogue(123, now);
    expect(getSteamAchievementSchema).toHaveBeenCalledTimes(1);
    expect(getGlobalAchievementPercentages).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(result).toEqual([{ apiname: "A", name: "Succès A", description: "Fais A.", percent: 20 }]);
  });

  it("ne refait AUCUN appel réseau pour un second appel dans la fenêtre de fraîcheur (24h)", async () => {
    const fetchedAt = new Date("2026-12-04T10:00:00Z");
    findUnique.mockResolvedValue({ appId: 123, achievements: [{ apiname: "A", name: "Succès A", description: "Fais A.", percent: 20 }], fetchedAt });
    const later = new Date(fetchedAt.getTime() + TOWER_STEAM_ACHIEVEMENT_CACHE_FRESHNESS_MS - 1000);
    const result = await getCachedSteamAchievementCatalogue(123, later);
    expect(getSteamAchievementSchema).not.toHaveBeenCalled();
    expect(getGlobalAchievementPercentages).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
    expect(result).toEqual([{ apiname: "A", name: "Succès A", description: "Fais A.", percent: 20 }]);
  });

  it("rappelle Steam une fois le cache périmé (24h dépassées)", async () => {
    const fetchedAt = new Date("2026-12-01T10:00:00Z");
    findUnique.mockResolvedValue({ appId: 123, achievements: [{ apiname: "A", name: "Succès A", description: "Fais A.", percent: 20 }], fetchedAt });
    getSteamAchievementSchema.mockResolvedValue([{ apiname: "B", name: "Succès B", description: "Fais B." }]);
    getGlobalAchievementPercentages.mockResolvedValue([{ apiname: "B", percent: 15 }]);
    const later = new Date(fetchedAt.getTime() + TOWER_STEAM_ACHIEVEMENT_CACHE_FRESHNESS_MS + 1000);
    const result = await getCachedSteamAchievementCatalogue(123, later);
    expect(getSteamAchievementSchema).toHaveBeenCalledTimes(1);
    expect(result).toEqual([{ apiname: "B", name: "Succès B", description: "Fais B.", percent: 15 }]);
  });

  it("retombe sur le cache périmé si Steam échoue", async () => {
    const fetchedAt = new Date("2026-12-01T10:00:00Z");
    const stale = [{ apiname: "A", name: "Succès A", description: "Fais A.", percent: 20 }];
    findUnique.mockResolvedValue({ appId: 123, achievements: stale, fetchedAt });
    getSteamAchievementSchema.mockRejectedValue(new Error("Steam indisponible"));
    const later = new Date(fetchedAt.getTime() + TOWER_STEAM_ACHIEVEMENT_CACHE_FRESHNESS_MS + 1000);
    const result = await getCachedSteamAchievementCatalogue(123, later);
    expect(result).toEqual(stale);
  });
});
