import { isSteamPlayXpEnabled } from "@/lib/steam-play-xp-rules";
import { isNowPlayingEnabled } from "@/lib/steam-now-playing";
import { isTowerSteamAutovalidateEnabled } from "@/lib/tower-steam-measure-rules";

/**
 * R06 : fenêtre « Partager mon activité Steam » (STEAM_SHARE_PROMPT_ENABLED, éteinte par défaut). Sans `STEAM_API_KEY`, rien
 * n'est lu chez Steam : partager n'apporterait rien et ne montrerait rien, donc pas de fenêtre.
 */
export function isSteamSharePromptEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.STEAM_SHARE_PROMPT_ENABLED === "true" && Boolean(env.STEAM_API_KEY);
}

/** Ce que la fenêtre a le droit d'annoncer. L'XP Steam n'est créditée qu'aux membres de la communauté par défaut. */
export function steamShareBenefits(defaultCommunityMember: boolean, env: Record<string, string | undefined> = process.env) {
  return {
    xp: isSteamPlayXpEnabled(env) && defaultCommunityMember,
    tower: env.TOWER_CHALLENGES_ENABLED === "true" && isTowerSteamAutovalidateEnabled(env),
    nowPlaying: isNowPlayingEnabled(env),
  };
}

/** Compte à qui la question peut encore être posée : Steam lié, pas de partage, pas de refus. */
export function canAskSteamShare(user: { steamId64: string | null; steamPlayXpEnabled: boolean; steamShareRefusedAt: Date | null }): boolean {
  return Boolean(user.steamId64) && !user.steamPlayXpEnabled && !user.steamShareRefusedAt;
}
