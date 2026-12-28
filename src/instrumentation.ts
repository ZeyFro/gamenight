import { voicePresenceWorkerConfig } from "./lib/voice-presence-worker";

export async function register() {
  // Garde positive en ligne : webpack (dev) la replie en constante pour le bundle Edge et en retire l'import
  // dynamique du runtime (sinon web-push -> https-proxy-agent -> 'http' fait planter `next dev --webpack`).
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.VERCEL) {
    // Plusieurs processus sur le serveur maison : un seul ouvre les connexions permanentes (scripts/gamenight-server.mjs).
    if (process.env.GAMENIGHT_WEB_ONLY === "true") return;
    // R12 : connexion permanente séparée (jeu affiché sur Discord). Éteinte, rien n'est chargé ni demandé à Discord. Son échec
    // n'arrête ni le serveur ni le vocal des soirées.
    const { isDiscordPresenceEnabled } = await import("./lib/discord-play-rules");
    if (isDiscordPresenceEnabled()) {
      const { discordPlayWorkerConfig, startDiscordPlayRuntime } = await import("./lib/discord-play-runtime");
      const play = discordPlayWorkerConfig(process.env);
      if (play) await startDiscordPlayRuntime(play).catch(() => console.error("[discord-play] worker failed to start"));
    }
    const config = voicePresenceWorkerConfig(process.env);
    if (!config) return;

    const { startVoicePresenceWorkerRuntime } = await import("./lib/voice-presence-worker-runtime");
    await startVoicePresenceWorkerRuntime(config);
  }
}
