import { externalSignal } from "./external-timeout";
import { cleanGameName } from "./discord-play-rules";

/**
 * R12 : connexion Gateway PERMANENTE du bot, distincte de celle des soirées (`discord-voice-gateway.ts`) : si l'intent privilégié
 * GUILD_PRESENCES (256) n'est pas coché dans le portail (code 4014), seule cette connexion s'arrête, pas le vocal des soirées.
 * Elle n'est ouverte que par `discord-play-runtime.ts`, interrupteurs allumés. Intents : GUILDS (1), GUILD_PRESENCES (256),
 * et GUILD_VOICE_STATES (128) seulement pour les parties vocales. Jamais GUILD_MEMBERS, jamais d'audio : aucune commande de
 * salon vocal n'est envoyée.
 *
 * Filtrage à la réception : des présences, seuls sortent l'identifiant du membre et le NOM des activités « joue à » (type 0).
 * Statut personnalisé, musique, stream, détails et statut en ligne ne sont ni retenus, ni journalisés, ni transmis. Aucun
 * paquet n'est journalisé. Pas de reprise (RESUME) : après une coupure, l'instantané `GUILD_CREATE` reconstitue l'état.
 */
export const INTENT_GUILDS = 1;
export const INTENT_GUILD_VOICE_STATES = 128;
export const INTENT_GUILD_PRESENCES = 256;

export function presenceIntents(voice: boolean): number {
  return INTENT_GUILDS | INTENT_GUILD_PRESENCES | (voice ? INTENT_GUILD_VOICE_STATES : 0);
}

export type PresenceEvents = {
  /** Nouvel instantané d'un serveur : remplace tout ce qui était connu de lui. */
  onGuild: (guildId: string, afkChannelId: string | null, at: number) => void;
  onPresence: (guildId: string, discordId: string, games: string[], at: number) => void;
  onVoice: (guildId: string, discordId: string, channelId: string | null, at: number) => void;
  /** Coupure : rien n'est compté après `at` (dernier battement acquitté). */
  onGap: (at: number) => void;
  onFatal: (closeCode: number) => void;
};

type Socket = {
  addEventListener(type: "message" | "close" | "error", listener: (event: { data?: unknown; code?: number }) => void): void;
  send(data: string): void;
  close(code?: number): void;
};

function playedGames(presence: unknown): { discordId: string; games: string[] } | null {
  const p = presence as { user?: { id?: unknown }; activities?: unknown } | null;
  if (!p || typeof p.user?.id !== "string" || !Array.isArray(p.activities)) return null;
  const games = p.activities.flatMap((a: { type?: unknown; name?: unknown }) =>
    a?.type === 0 && typeof a.name === "string" ? [cleanGameName(a.name)] : []);
  return { discordId: p.user.id, games: [...new Set(games.filter(Boolean))] };
}

export function createPresenceGateway(options: {
  token: string;
  voice: boolean;
  events: PresenceEvents;
  createSocket?: (url: string) => Socket;
  fetchGatewayUrl?: () => Promise<string>;
  now?: () => number;
}) {
  const now = options.now ?? Date.now;
  const createSocket = options.createSocket ?? (url => new WebSocket(url) as unknown as Socket);
  const fetchUrl = options.fetchGatewayUrl ?? (async () => {
    const response = await fetch("https://discord.com/api/v10/gateway/bot", { headers: { Authorization: `Bot ${options.token}` }, signal: externalSignal() });
    if (!response.ok) throw new Error(`Discord Gateway lookup failed (${response.status})`);
    return (await response.json() as { url: string }).url;
  });
  let socket: Socket | null = null;
  let heartbeat: ReturnType<typeof setTimeout> | null = null;
  let reconnect: ReturnType<typeof setTimeout> | null = null;
  let stopped = true;
  let awaitingAck = false;
  let lastAckAt = 0;
  let sequence: number | null = null;
  // Au moins 5 s entre deux IDENTIFY, jusqu'à 5 min : le quota Discord (1 000 par jour) reste très loin.
  let retryMs = 5_000;

  const send = (op: number, d: unknown) => socket?.send(JSON.stringify({ op, d }));
  const clearTimers = () => {
    if (heartbeat) clearTimeout(heartbeat);
    if (reconnect) clearTimeout(reconnect);
    heartbeat = reconnect = null;
  };

  function beat(interval: number) {
    if (stopped || !socket) return;
    if (awaitingAck) { socket.close(4000); return; }
    send(1, sequence);
    awaitingAck = true;
    heartbeat = setTimeout(() => beat(interval), interval);
  }

  function dispatch(type: string | null | undefined, data: Record<string, unknown>) {
    const at = now();
    if (type === "GUILD_CREATE" && typeof data.id === "string" && data.unavailable !== true) {
      retryMs = 5_000;
      options.events.onGuild(data.id, typeof data.afk_channel_id === "string" ? data.afk_channel_id : null, at);
      for (const state of Array.isArray(data.voice_states) ? data.voice_states : []) {
        if (typeof state?.user_id === "string" && typeof state.channel_id === "string") options.events.onVoice(data.id, state.user_id, state.channel_id, at);
      }
      for (const presence of Array.isArray(data.presences) ? data.presences : []) {
        const played = playedGames(presence);
        if (played) options.events.onPresence(data.id, played.discordId, played.games, at);
      }
    } else if (type === "GUILD_DELETE" && typeof data.id === "string") {
      options.events.onGuild(data.id, null, at);
    } else if (type === "PRESENCE_UPDATE" && typeof data.guild_id === "string") {
      const played = playedGames(data);
      if (played) options.events.onPresence(data.guild_id, played.discordId, played.games, at);
    } else if (type === "VOICE_STATE_UPDATE" && typeof data.guild_id === "string" && typeof data.user_id === "string") {
      options.events.onVoice(data.guild_id, data.user_id, typeof data.channel_id === "string" ? data.channel_id : null, at);
    }
  }

  function retry() {
    if (stopped) return;
    reconnect = setTimeout(() => { void open(); }, retryMs);
    retryMs = Math.min(retryMs * 2, 300_000);
  }

  async function open() {
    let url: URL;
    try {
      url = new URL(await fetchUrl());
      if (url.protocol !== "wss:" || !/(^|\.)discord\.gg$/.test(url.hostname)) throw new Error("Invalid Discord Gateway URL");
    } catch {
      console.warn("[discord-play] Gateway lookup failed; retrying");
      retry();
      return;
    }
    if (stopped) return;
    url.searchParams.set("v", "10");
    url.searchParams.set("encoding", "json");
    const next = createSocket(url.href);
    socket = next;
    sequence = null;
    awaitingAck = false;
    lastAckAt = now();
    next.addEventListener("message", event => {
      if (stopped || socket !== next) return;
      let packet: { op?: number; d?: unknown; s?: number | null; t?: string | null };
      try { packet = JSON.parse(String(event.data)); } catch { return; }
      if (!packet) return;
      if (packet.op === 10) {
        const interval = (packet.d as { heartbeat_interval?: number } | null)?.heartbeat_interval;
        if (!interval || interval < 1_000) { next.close(4000); return; }
        heartbeat = setTimeout(() => beat(interval), Math.floor(interval * Math.random()));
        send(2, { token: options.token, intents: presenceIntents(options.voice), properties: { os: "linux", browser: "gamenight", device: "gamenight" } });
      } else if (packet.op === 11) {
        awaitingAck = false;
        lastAckAt = now();
      } else if (packet.op === 1) {
        send(1, sequence);
      } else if (packet.op === 7 || packet.op === 9) {
        next.close(4000);
      } else if (packet.op === 0) {
        if (typeof packet.s === "number") sequence = packet.s;
        if (packet.d && typeof packet.d === "object") dispatch(packet.t, packet.d as Record<string, unknown>);
      }
    });
    next.addEventListener("error", () => { if (!stopped && socket === next) next.close(4000); });
    next.addEventListener("close", event => {
      if (socket !== next) return;
      socket = null;
      clearTimers();
      if (stopped) return;
      options.events.onGap(lastAckAt);
      // Jeton refusé, shard ou intents invalides ou non autorisés : réessayer ne changera rien.
      if ([4004, 4010, 4011, 4012, 4013, 4014].includes(event.code ?? 0)) {
        stopped = true;
        options.events.onFatal(event.code ?? 0);
        return;
      }
      retry();
    });
  }

  return {
    async start() {
      if (!stopped) return;
      stopped = false;
      await open();
    },
    /** Redemande un instantané complet (nouvel accord : ses présences passées ont été jetées à la réception). */
    reconnect() { socket?.close(4000); },
    stop() {
      if (stopped) return;
      stopped = true;
      clearTimers();
      socket?.close(1000);
      socket = null;
    },
  };
}
