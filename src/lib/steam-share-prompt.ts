import { isSteamPlayXpEnabled } from "@/lib/steam-play-xp-rules";
import { isNowPlayingEnabled } from "@/lib/steam-now-playing";
import { isTowerSteamAutovalidateEnabled } from "@/lib/tower-steam-measure-rules";

/**
 * R06 : partage actif par défaut et fenêtre qui l'annonce (STEAM_SHARE_PROMPT_ENABLED, éteinte par défaut). Sans `STEAM_API_KEY`, rien
 * n'est lu chez Steam : partager n'apporterait rien et ne montrerait rien, donc pas de fenêtre.
 */
export function isSteamSharePromptEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.STEAM_SHARE_PROMPT_ENABLED === "true" && Boolean(env.STEAM_API_KEY);
}

/** Ce que la fenêtre a le droit d'annoncer. L'XP Steam demande d'être membre ACTIF d'au moins une communauté ACTIVE. */
export function steamShareBenefits(activeMember: boolean, env: Record<string, string | undefined> = process.env) {
  return {
    xp: isSteamPlayXpEnabled(env) && activeMember,
    tower: env.TOWER_CHALLENGES_ENABLED === "true" && isTowerSteamAutovalidateEnabled(env),
    nowPlaying: isNowPlayingEnabled(env),
  };
}

/** Compte dont le partage peut s'allumer par défaut : Steam lié, pas encore de partage, jamais de refus. */
export function canAskSteamShare(user: { steamId64: string | null; steamPlayXpEnabled: boolean; steamShareRefusedAt: Date | null }): boolean {
  return Boolean(user.steamId64) && !user.steamPlayXpEnabled && !user.steamShareRefusedAt;
}
