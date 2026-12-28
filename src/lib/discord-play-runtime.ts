import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { isVercelPreview } from "@/lib/preview-safety";
import { createPresenceGateway } from "@/lib/discord-presence-gateway";
import { createPlayTracker } from "@/lib/discord-play-tracker";
import { loadConsentedDiscordIds, loadIgnoredGameKeys, purgeDiscordPlay, recordDiscordSpan, recordDiscordVoice } from "@/lib/discord-play";
import {
  DISCORD_PLAY_CONSENT_REFRESH_MS, DISCORD_PLAY_FLUSH_MS, isDiscordPresenceEnabled, isDiscordVoicePartyEnabled,
} from "@/lib/discord-play-rules";

type Env = Record<string, string | undefined>;
/** Au plus une reconnexion « nouvel accord » par tranche : le quota d'IDENTIFY reste intact. */
const RECONNECT_MIN_MS = 10 * 60_000;

/** `null` = rien à ouvrir : interrupteur éteint, processus autre que le bot, instance isolée ou en pause. */
export function discordPlayWorkerConfig(env: Env = process.env): { token: string; voice: boolean } | null {
  if (env.VOICE_PRESENCE_WORKER_MODE !== "standalone" || !isDiscordPresenceEnabled(env) || isVercelPreview(env)) return null;
  const token = env.DISCORD_BOT_TOKEN?.trim();
  if (!token) return null;
  return { token, voice: isDiscordVoicePartyEnabled(env) };
}

export async function startDiscordPlayRuntime(
  config: { token: string; voice: boolean },
  options: { createGateway?: typeof createPresenceGateway; now?: () => number } = {},
) {
  const now = options.now ?? Date.now;
  const tracker = createPlayTracker({ voice: config.voice });
  let timers: ReturnType<typeof setInterval>[] = [];
  let pendingReconnect = false;
  let lastReconnectAt = now();
  let writes: Promise<void> = Promise.resolve();

  const report = (step: string, error: unknown) => {
    persistServerError("worker:discord-play", error, { route: "worker/discord-play", code: step });
    logger.error("discord-play", error, { step });
  };
  /** Les écritures se suivent : jamais deux sur la même ligne en même temps. */
  const write = (step: string, work: () => Promise<unknown>) => {
    writes = writes.then(work).then(() => undefined, error => report(step, error));
  };

  const gateway = (options.createGateway ?? createPresenceGateway)({
    token: config.token,
    voice: config.voice,
    events: {
      onGuild: tracker.guild,
      onPresence: tracker.presence,
      onVoice: tracker.voice,
      onGap: tracker.gap,
      onFatal: code => {
        // La connexion des soirées (vocal) est à part : elle continue. Le processus aussi.
        console.error(`[discord-play] Gateway refused the connection (close ${code})${code === 4014 ? ": enable Presence Intent in the Developer Portal" : ""}; presence disabled until restart`);
        stopTimers();
      },
    },
  });

  async function refresh() {
    tracker.setIgnored(await loadIgnoredGameKeys());
    if (tracker.setConsented(await loadConsentedDiscordIds())) pendingReconnect = true;
    if (pendingReconnect && now() - lastReconnectAt >= RECONNECT_MIN_MS) {
      pendingReconnect = false;
      lastReconnectAt = now();
      gateway.reconnect();
    }
  }

  function flush(): Promise<void> {
    for (const span of tracker.flush(now())) write("span", () => recordDiscordSpan(span));
    if (config.voice) for (const party of tracker.parties()) write("party", () => recordDiscordVoice(party));
    return writes;
  }

  function stopTimers() {
    timers.forEach(clearInterval);
    timers = [];
  }

  await refresh();
  // Premier instantané : les accords sont connus avant la connexion, aucune reconnexion à prévoir.
  pendingReconnect = false;
  await gateway.start();
  timers = [
    setInterval(() => { void refresh().catch(error => report("refresh", error)); }, DISCORD_PLAY_CONSENT_REFRESH_MS),
    setInterval(() => { void flush(); }, DISCORD_PLAY_FLUSH_MS),
    setInterval(() => write("purge", () => purgeDiscordPlay()), 24 * 60 * 60_000),
  ];

  return {
    refresh,
    flush,
    stop() {
      stopTimers();
      gateway.stop();
    },
  };
}
