// @vitest-environment node
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

const runnerUrl = pathToFileURL(resolve("scripts/gamenight-server.mjs")).href;
type Runner = { processCount: (env: Record<string, string | undefined>) => number; voiceWorkerExpected: (env: Record<string, string | undefined>) => boolean };
const dirs: string[] = [];
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

/** Un faux site : chaque processus répond son rôle ; « /mort » l'arrête. */
function start(body: string, count = 3, minUptimeMs = 0) {
  const dir = mkdtempSync(join(tmpdir(), "gn-cluster-"));
  dirs.push(dir);
  const file = join(dir, "site.mjs");
  writeFileSync(file, `
    import cluster from "node:cluster";
    import { createServer } from "node:http";
    import { startCluster } from ${JSON.stringify(runnerUrl)};
    if (cluster.isPrimary) startCluster(${count}, { minUptimeMs: ${minUptimeMs} });
    else { ${body} }
  `);
  const child = spawn(process.execPath, [file], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const exited = new Promise<number | null>((ok) => child.on("exit", (code) => ok(code)));
  const until = async (test: (text: string) => boolean) => {
    for (let i = 0; i < 200; i += 1) { if (test(out)) return; await new Promise((ok) => setTimeout(ok, 50)); }
    throw new Error(`Pas arrivé : ${out}`);
  };
  return { child, exited, until, output: () => out };
}
const SITE = `
  const s = createServer((q, r) => { if (q.url === "/mort") process.exit(3); r.end(process.pid + " " + process.env.GAMENIGHT_WEB_ONLY); });
  s.listen(0, "127.0.0.1", () => console.log("pret " + process.env.GAMENIGHT_WEB_ONLY + " " + s.address().port));
  process.on("SIGTERM", () => { console.log("arret"); process.exit(0); });
`;
const lines = (text: string, motif: RegExp) => text.match(motif)?.length ?? 0;

describe("site en plusieurs processus (GAMENIGHT_PROCESSES)", () => {
  it("1 par défaut et pour toute valeur invalide, 8 au plus", async () => {
    const { processCount } = await import(/* @vite-ignore */ runnerUrl) as Runner;
    expect(processCount({})).toBe(1);
    expect(processCount({ GAMENIGHT_PROCESSES: " 4 " })).toBe(4);
    for (const bad of ["", "0", "9", "2.5", "-1", "quatre"]) expect(processCount({ GAMENIGHT_PROCESSES: bad })).toBe(1);
  });

  it("un seul processus porte les connexions Discord ; arrêt propre de tous, code 0", async () => {
    const site = start(SITE);
    await site.until((t) => lines(t, /pret/g) === 3);
    expect([lines(site.output(), /pret false/g), lines(site.output(), /pret true/g)]).toEqual([1, 2]);
    expect(new Set(site.output().match(/\d+$/gm)).size).toBe(1); // même port partagé
    site.child.kill("SIGTERM");
    expect(await site.exited).toBe(0);
    expect(lines(site.output(), /arret/g)).toBe(3);
  }, 20_000);

  it("un processus tombé est relancé avec le même rôle, le site répond toujours", async () => {
    const site = start(SITE);
    await site.until((t) => lines(t, /pret/g) === 3);
    const port = /pret \w+ (\d+)/.exec(site.output())![1];
    await fetch(`http://127.0.0.1:${port}/mort`).catch(() => undefined);
    await site.until((t) => lines(t, /pret/g) === 4);
    expect(lines(site.output(), /pret false/g) + lines(site.output(), /pret true/g)).toBe(4);
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200);
    site.child.kill("SIGTERM");
    expect(await site.exited).toBe(0);
  }, 20_000);

  it("un processus qui meurt dès son démarrage arrête tout avec le code 1", async () => {
    const site = start(`process.exit(2);`, 2, 60_000);
    expect(await site.exited).toBe(1);
  }, 20_000);

  it("les processus en plus n'attendent ni n'ouvrent aucune connexion permanente", async () => {
    const { voiceWorkerExpected } = await import(/* @vite-ignore */ runnerUrl) as Runner;
    const env = { VOICE_PRESENCE_WORKER_MODE: "standalone", VOICE_PRESENCE_ENABLED: "true" };
    expect(voiceWorkerExpected(env)).toBe(true);
    expect(voiceWorkerExpected({ ...env, GAMENIGHT_WEB_ONLY: "true" })).toBe(false);
    const config = vi.fn(() => null);
    vi.doMock("@/lib/voice-presence-worker", () => ({ voicePresenceWorkerConfig: config }));
    vi.doMock("./voice-presence-worker", () => ({ voicePresenceWorkerConfig: config }));
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("VERCEL", undefined);
    vi.stubEnv("GAMENIGHT_WEB_ONLY", "true");
    const { register } = await import("../instrumentation");
    await register();
    expect(config).not.toHaveBeenCalled();
    vi.stubEnv("GAMENIGHT_WEB_ONLY", "false");
    await register();
    expect(config).toHaveBeenCalledOnce();
  });
});
