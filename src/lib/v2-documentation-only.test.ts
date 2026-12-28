import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Cahier §27.3 / D16 : « V2 : bot gateway permanent et rangs importés
 * (documentation seulement) ».
 *
 * L'import de rangs C102 est un chantier séparé, désactivé par défaut, qui n'ouvre aucune passerelle Discord. La passerelle des
 * soirées (présences vocales v1.1) reste à `GUILDS` + `GUILD_VOICE_STATES` (1 | 128). R12 (validé par Maxime) ajoute UNE connexion
 * permanente, `discord-presence-gateway.ts`, seule à demander l'intent privilégié `GUILD_PRESENCES` (256), et seulement avec
 * `DISCORD_PLAY_ENABLED` et `DISCORD_PRESENCE_ENABLED` à `true` (éteints par défaut) : un refus de cet intent ne coupe pas le
 * vocal des soirées. `GUILD_MEMBERS` (2) reste interdit partout.
 */

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) =>
    statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]
  );
}

const sourceFiles = walk("src").filter(
  (file) => /\.(ts|tsx)$/.test(file) && !/\.(test|spec)\./.test(file)
);
// R12 : un seul fichier a le droit de nommer l'intent privilégié de présence (vérifié à part plus bas).
const PRESENCE_GATEWAY = "discord-presence-gateway.ts";
const source = sourceFiles.filter((file) => !file.endsWith(PRESENCE_GATEWAY)).map((file) => readFileSync(file, "utf8")).join("\n");
const envExample = readFileSync(".env.example", "utf8");
const charges = readFileSync("docs/CAHIER_DES_CHARGES.md", "utf8");
const final = readFileSync("docs/CAHIER_FINAL.md", "utf8");
const plan = readFileSync("docs/PLAN-J14-20261201.md", "utf8");
const gateway = readFileSync("src/lib/discord-voice-gateway.ts", "utf8");

describe("D16 — bot gateway permanent hors code", () => {
  it("les documents situent la V2 après le lancement et ne la livrent pas", () => {
    expect(charges).toContain("### 27.3. V2 — documenter seulement");
    expect(charges).toMatch(/bot gateway permanent.*rangs importés/);
    // Décision du 29/11 : le bot permanent (C101) est retiré du cahier, repris après le serveur maison.
    expect(final).toMatch(/\| C101 \|.*Hors cahier : après le serveur maison/);
    expect(final).toMatch(/\| D16 \|.*documentation seulement/);
    expect(plan).toMatch(/V2 \(bot gateway, rangs importés\).*documentation seulement/);
  });

  it("l'import C102 reste fermé par défaut et documente des clés vides", () => {
    expect(envExample).toMatch(/^GAME_RANK_IMPORT_ENABLED=$/m);
    expect(envExample).toMatch(/^RIOT_LOL_API_KEY=$/m);
    expect(envExample).toMatch(/^RIOT_TFT_API_KEY=$/m);
    expect(envExample).toMatch(/^RIOT_VALORANT_API_KEY=$/m);
    expect(envExample).toMatch(/^FACEIT_API_KEY=$/m);
    expect(envExample).toMatch(/^HYPIXEL_API_KEY=$/m);
    expect(source).toContain('process.env[GAME_RANK_IMPORT_FLAG] === "true"');
  });

  it("l'import de rangs ne dépend pas du bot Discord permanent", () => {
    expect(source).toMatch(/api\.riotgames\.com/);
    expect(source).toMatch(/api\.hypixel\.net/);
    expect(source).not.toMatch(/GUILD_MEMBERS|GUILD_PRESENCES/);
  });

  it("la seule passerelle Discord reste éteinte par défaut", () => {
    expect(envExample).toMatch(/^VOICE_PRESENCE_ENABLED=$/m);
    expect(gateway).toContain('env.VOICE_PRESENCE_ENABLED !== "true"');
  });

  it("la passerelle permanente (R12) est fermée par défaut et ne demande que ses trois intents", async () => {
    const { discordPlayWorkerConfig } = await import("./discord-play-runtime");
    const bot = { VOICE_PRESENCE_WORKER_MODE: "standalone", DISCORD_BOT_TOKEN: "test" };
    for (const flags of [{}, { DISCORD_PRESENCE_ENABLED: "true" }, { DISCORD_PLAY_ENABLED: "true" }, { DISCORD_PLAY_ENABLED: "true", DISCORD_VOICE_PARTY_ENABLED: "true" }]) {
      expect(discordPlayWorkerConfig({ ...bot, ...flags })).toBeNull();
    }
    expect(discordPlayWorkerConfig({ ...bot, DISCORD_PLAY_ENABLED: "true", DISCORD_PRESENCE_ENABLED: "true" })).toEqual({ token: "test", voice: false });
    const { presenceIntents } = await import("./discord-presence-gateway");
    expect(presenceIntents(false)).toBe(1 | 256);
    expect(presenceIntents(true)).toBe(1 | 128 | 256);
  });

  it("la passerelle des soirées ne demande aucun intent privilégié", () => {
    const identify = gateway.match(/intents:\s*([0-9\s|]+)/);
    expect(identify).not.toBeNull();
    const intents = identify![1]
      .split("|")
      .map((part) => Number(part.trim()))
      .filter((value) => value > 0);
    expect(intents.sort((a, b) => a - b)).toEqual([1, 128]);
    expect(gateway).not.toMatch(/GUILD_MEMBERS|GUILD_PRESENCES/);
  });
});
