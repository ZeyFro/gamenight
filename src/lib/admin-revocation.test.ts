import { afterEach, describe, expect, it, vi } from "vitest";
import { getEffectiveAdminDiscordIds, getRevokedAdminDiscordIds } from "@/lib/admin-revocation";
import { isAdminUser } from "@/lib/admin-rules";

const findMany = vi.fn();
const db = (rows: { target: string | null }[]) => {
  findMany.mockReset();
  findMany.mockResolvedValue(rows);
  return { sensitiveOperationLog: { findMany } } as never;
};

afterEach(() => vi.unstubAllEnvs());

describe("révocation admin : ensemble effectif", () => {
  it("liste vide : aucune lecture en base", async () => {
    vi.stubEnv("ADMIN_DISCORD_IDS", "");
    expect(await getEffectiveAdminDiscordIds(db([]))).toEqual(new Set());
    expect(findMany).not.toHaveBeenCalled();
  });
  it("un admin révoqué est retiré de la liste de secours, les autres restent", async () => {
    vi.stubEnv("ADMIN_DISCORD_IDS", "111, 222");
    expect(await getEffectiveAdminDiscordIds(db([{ target: "111" }]))).toEqual(new Set(["222"]));
  });
  it("sans révocation, la liste d'environnement est inchangée", async () => {
    vi.stubEnv("ADMIN_DISCORD_IDS", "111,222");
    expect(await getEffectiveAdminDiscordIds(db([]))).toEqual(new Set(["111", "222"]));
  });
  it("la lecture des révocations ignore les cibles vides", async () => {
    expect(await getRevokedAdminDiscordIds(db([{ target: null }, { target: "5" }]))).toEqual(new Set(["5"]));
  });
  it("révoqué + role USER : refusé ; role ADMIN remis en base : ré-octroi explicite", async () => {
    vi.stubEnv("ADMIN_DISCORD_IDS", "111");
    const ids = await getEffectiveAdminDiscordIds(db([{ target: "111" }]));
    expect(isAdminUser({ discordId: "111", role: "USER" }, ids)).toBe(false);
    expect(isAdminUser({ discordId: "111", role: "ADMIN" }, ids)).toBe(true);
  });
  it("lecture impossible : l'erreur remonte (échec fermé côté appelant)", async () => {
    vi.stubEnv("ADMIN_DISCORD_IDS", "111");
    const client = db([]);
    findMany.mockRejectedValue(new Error("base"));
    await expect(getEffectiveAdminDiscordIds(client)).rejects.toThrow("base");
  });
});
