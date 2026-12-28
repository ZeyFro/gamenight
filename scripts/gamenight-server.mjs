import cluster from "node:cluster";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { guardTraffic } from "./garde-trafic.mjs";

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 40_000;
const HTTP_DRAIN_GRACE_MS = 3_000;

// Délai maximal d'arrêt propre (VOICE_WORKER_SHUTDOWN_TIMEOUT_MS), borné à 1 s - 10 min ; valeur invalide = défaut.
// Le défaut reste sous TimeoutStopSec=45s (systemd) et stop_grace_period 45s (compose).
export function shutdownTimeoutMs(env = process.env) {
  const raw = env.VOICE_WORKER_SHUTDOWN_TIMEOUT_MS?.trim();
  const value = raw ? Number(raw) : DEFAULT_SHUTDOWN_TIMEOUT_MS;
  return Number.isSafeInteger(value) && value >= 1_000 && value <= 600_000 ? value : DEFAULT_SHUTDOWN_TIMEOUT_MS;
}

/**
 * Interface d'écoute : 127.0.0.1 par défaut (cloudflared sur le même hôte). `GAMENIGHT_LISTEN_HOST=0.0.0.0` est réservé au
 * conteneur, joint par son réseau interne : ne jamais publier le port sur l'hôte sans le lier à 127.0.0.1.
 * @param {Record<string, string | undefined>} [env]
 */
export function listenHost(env = process.env) {
  const host = env.GAMENIGHT_LISTEN_HOST?.trim() || "127.0.0.1";
  if (host !== "127.0.0.1" && host !== "0.0.0.0") {
    throw Object.assign(new Error("GAMENIGHT_LISTEN_HOST doit valoir 127.0.0.1 ou 0.0.0.0"), { code: "GAMENIGHT_LISTEN_HOST_INVALIDE" });
  }
  return host;
}

// Même règle que src/lib/preview-safety.ts : hors Vercel, un mode présent et différent de « primary » isole l'instance,
// et le worker vocal ne s'enregistre pas. Le serveur doit alors démarrer quand même.
/** @param {Record<string, string | undefined>} [env] */
export function voiceWorkerExpected(env = process.env) {
  const isolated = !env.VERCEL_ENV && env.GAMENIGHT_RUNTIME_MODE !== undefined && env.GAMENIGHT_RUNTIME_MODE !== "primary";
  if (env.GAMENIGHT_WEB_ONLY === "true") return false; // plusieurs processus : le premier seul porte les connexions Discord
  if (env.READ_ONLY_MODE === "true") return false; // pause : le worker ne s'inscrit pas (src/lib/read-only.ts)
  return env.VOICE_PRESENCE_WORKER_MODE === "standalone" && env.VOICE_PRESENCE_ENABLED === "true" && !isolated;
}

/**
 * Nombre de processus du site (`GAMENIGHT_PROCESSES`, 1 à 8, défaut 1) : un seul processus Node n'utilise qu'un cœur pour
 * dessiner les pages. Valeur invalide = 1.
 * @param {Record<string, string | undefined>} [env]
 */
export function processCount(env = process.env) {
  const value = Number(env.GAMENIGHT_PROCESSES?.trim() || 1);
  return Number.isSafeInteger(value) && value >= 1 && value <= 8 ? value : 1;
}

/** Un processus mort plus tôt que ce délai après son lancement ne démarrera pas mieux au suivant. */
const MIN_UPTIME_MS = 30_000;

/**
 * Lance `count` processus qui se partagent le port. Le premier porte aussi les connexions permanentes à Discord ; les autres
 * reçoivent `GAMENIGHT_WEB_ONLY=true` et n'en ouvrent jamais. Un processus tombé est relancé avec le même rôle ; s'il tombe dès son
 * démarrage, tout s'arrête en erreur et Docker ou systemd relance l'ensemble.
 */
export function startCluster(count, { minUptimeMs = MIN_UPTIME_MS } = {}) {
  let stopping = false;
  let code = 0;
  const stop = (exitCode) => {
    if (stopping) return;
    stopping = true;
    code = exitCode;
    const workers = Object.values(cluster.workers ?? {});
    if (workers.length === 0) process.exit(code);
    for (const worker of workers) worker?.process.kill("SIGTERM");
  };
  const launch = (index) => {
    const startedAt = Date.now();
    const worker = cluster.fork({ GAMENIGHT_WEB_ONLY: index === 0 ? "false" : "true" });
    worker.on("exit", (exitCode) => {
      if (stopping) {
        if (exitCode !== 0) code = 1;
        if (Object.keys(cluster.workers ?? {}).length === 0) process.exit(code);
        return;
      }
      console.error(`[gamenight] process ${index + 1}/${count} exited (${exitCode ?? "signal"})`);
      if (Date.now() - startedAt < minUptimeMs) stop(1);
      else launch(index);
    });
  };
  // Ctrl+C atteint déjà chaque processus du terminal : le renvoyer serait un second signal, donc un arrêt brutal.
  for (const signal of ["SIGTERM", "SIGHUP"]) process.on(signal, () => stop(0));
  process.on("SIGINT", () => { stopping = true; });
  for (let index = 0; index < count; index += 1) launch(index);
}

// SIGBREAK = Ctrl+Break Windows ; SIGHUP = fermeture de la console Windows / du terminal.
const SHUTDOWN_SIGNALS = ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"];

export async function startGameNightServer(app, port = 3000, host = "127.0.0.1") {
  const workerState = globalThis.__gamenightVoicePresenceWorkerState ??= { sessionStopper: null };
  workerState.hostOwnsSignals = true;
  const server = createServer(guardTraffic(app.getRequestHandler()));
  let stopWorker;
  let stopping;
  const preparing = Promise.resolve().then(() => app.prepare());

  const shutdown = () => {
    if (stopping) {
      console.error("[gamenight] second signal received; forcing immediate exit");
      process.exit(1);
    }
    const timeoutMs = shutdownTimeoutMs();
    setTimeout(() => {
      console.error(`[gamenight] graceful shutdown exceeded ${timeoutMs} ms; forcing exit`);
      process.exit(1);
    }, timeoutMs);
    stopping = (async () => {
      try {
        await preparing;
        // Serveur et worker en parallèle : une connexion HTTP maintenue ouverte ne doit jamais retarder le flush ni la libération du bail.
        const serverClosed = server.listening
          ? new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
          : Promise.resolve();
        server.closeIdleConnections();
        const [workerResult] = await Promise.allSettled([stopWorker?.()]);
        serverClosed.catch(() => undefined);
        // Le worker est vidé : laisser un court délai aux requêtes actives, puis couper ce qui reste.
        await Promise.race([serverClosed, new Promise(resolve => setTimeout(resolve, HTTP_DRAIN_GRACE_MS).unref())]);
        server.closeAllConnections();
        if (workerResult.status === "rejected") throw workerResult.reason;
        await app.close();
        process.exit(process.exitCode || 0);
      } catch {
        console.error("[gamenight] graceful shutdown failed");
        process.exit(1);
      }
    })();
  };
  for (const signal of SHUTDOWN_SIGNALS) process.on(signal, shutdown);

  await preparing;
  // Capture before signal handlers unregister the shared runtime during its flush.
  stopWorker = globalThis.__gamenightVoicePresenceWorkerState?.stop;
  if (voiceWorkerExpected() && !stopWorker) {
    throw new Error("Voice presence worker did not register");
  }
  if (!stopping) {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, resolve);
    });
  }
  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const host = listenHost();
    // Même garde qu'au build : avec GAMENIGHT_MIGRATION_GATE=strict, une base en retard sur le code empêche le démarrage.
    if (cluster.isPrimary && process.env.GAMENIGHT_MIGRATION_GATE !== undefined) {
      const { run } = await import("./assert-migrations-applied.mjs");
      if ((await run()) !== 0) process.exit(1);
    }
    const count = processCount();
    if (cluster.isPrimary && count > 1) {
      startCluster(count);
    } else {
      const { default: next } = await import("next");
      const app = next({ dev: false, hostname: "127.0.0.1", port: 3000 });
      await startGameNightServer(app, 3000, host);
    }
  } catch (error) {
    // Code ou nom seulement : un message peut citer une adresse de base ou un secret.
    console.error(`[gamenight] server failed to start (${error?.code ?? error?.name ?? "unknown"})`);
    process.exit(1);
  }
}
