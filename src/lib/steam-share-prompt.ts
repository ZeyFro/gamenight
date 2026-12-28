import type { Prisma } from "@prisma/client";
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

/** Arrivée de R12 sur main : avant, toute XP « STEAM_PLAY » venait de Steam. */
const DISCORD_PLAY_SINCE = new Date("2026-12-28T15:49:00Z");

/**
 * Comptes sans trace d'un ancien partage Steam. Une coupure faite avant que `steamShareRefusedAt` soit toujours rempli se reconnaît
 * à un relevé ou à de l'XP Steam (seuls les comptes qui partageaient en ont) : elle n'est jamais rallumée. Le jeu lu sur Discord
 * (R12) écrit dans les mêmes tables sous son propre accord : il ne compte pas (ses lignes n'ont jamais de `lastSampleAt`).
 * Sans trace, une coupure est indiscernable d'un compte qui n'a jamais choisi.
 */
export const STEAM_SHARE_NO_PAST_CUT_WHERE = {
  steamPlayDays: { none: { lastSampleAt: { not: null } } },
  xpEvents: { none: { reason: "STEAM_PLAY", OR: [{ createdAt: { lt: DISCORD_PLAY_SINCE } }, { sourceId: { startsWith: "party:" } }] } },
} satisfies Prisma.UserWhereInput;
