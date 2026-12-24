import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { refreshAllDiscordProfiles } from "./discord-profile";
import { prisma } from "./prisma";

describe.skipIf(!process.env.TEST_DATABASE_URL)("hors Vercel, rien ne coupe un passage", () => {
  const discordId = "990000000000000142";
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await prisma.user.deleteMany({ where: { discordId } });
  });

  it("rafraîchissement des profils : budget épuisé = aucun appel Discord de plus", async () => {
    vi.stubEnv("DISCORD_BOT_TOKEN", "faux");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 500 }));
    await prisma.user.create({ data: { discordId, discordName: "Budget" } });
    await refreshAllDiscordProfiles(Date.now() - 1);
    expect(fetchMock).not.toHaveBeenCalled();
    await refreshAllDiscordProfiles();
    expect(fetchMock).toHaveBeenCalled();
  });

  it("le serveur refuse de démarrer si une migration manque, sans citer la base", () => {
    const dir = mkdtempSync(join(tmpdir(), "gate-"));
    mkdirSync(join(dir, "29990101000000_absente"));
    try {
      const env = { ...process.env, VERCEL: undefined, VERCEL_ENV: undefined, GAMENIGHT_MIGRATION_GATE: "strict", DATABASE_URL: process.env.TEST_DATABASE_URL, MIGRATION_GATE_DATABASE_URL: undefined, MIGRATION_GATE_DIR: dir };
      const result = spawnSync(process.execPath, ["scripts/gamenight-server.mjs"], { encoding: "utf8", timeout: 30_000, env });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("29990101000000_absente");
      expect(result.stderr).not.toContain("127.0.0.1");
    } finally {
      rmSync(dir, { recursive: true });
    }
  }, 40_000);
});
