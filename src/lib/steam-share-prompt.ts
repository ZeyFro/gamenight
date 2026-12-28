import type { Prisma } from "@prisma/client";
import { isSteamPlayXpEnabled } from "@/lib/steam-play-xp-rules";
import { isNowPlayingEnabled } from "@/lib/steam-now-playing";
import { isTowerSteamAutovalidateEnabled } from "@/lib/tower-steam-measure-rules";

/**
 * R06 : partage de l'activité Steam ACTIF PAR DÉFAUT, avec droit d'opposition (STEAM_SHARE_PROMPT_ENABLED, nom historique, éteint
 * par défaut : alors rien ne s'active tout seul et aucune information n'est montrée). Sans `STEAM_API_KEY`, rien n'est lu chez
 * Steam : rien à partager. Le refus et la coupure, eux, sont enregistrés quel que soit l'interrupteur.
 */
export function isSteamShareDefaultEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.STEAM_SHARE_PROMPT_ENABLED === "true" && Boolean(env.STEAM_API_KEY);
}

/** Ce que l'information a le droit d'annoncer. L'XP Steam demande d'être membre ACTIF d'au moins une communauté ACTIVE. */
export function steamShareBenefits(activeMember: boolean, env: Record<string, string | undefined> = process.env) {
  return {
    xp: isSteamPlayXpEnabled(env) && activeMember,
    tower: env.TOWER_CHALLENGES_ENABLED === "true" && isTowerSteamAutovalidateEnabled(env),
    nowPlaying: isNowPlayingEnabled(env),
  };
}

/** L'information reste à montrer : Steam lié, ni refus ni coupure, jamais affichée. */
export function needsSteamShareNotice(user: { steamId64: string | null; steamShareRefusedAt: Date | null; steamShareInfoShownAt: Date | null }): boolean {
  return Boolean(user.steamId64) && !user.steamShareRefusedAt && !user.steamShareInfoShownAt;
}

/** Arrivée de R12 sur main : avant, tout temps et toute XP « STEAM_PLAY » venaient de Steam. */
const DISCORD_PLAY_SINCE = new Date("2026-12-28T15:49:00Z");

/**
 * Comptes dont le partage peut être activé par défaut : ni refus ni coupure. Une coupure faite avant que `steamShareRefusedAt`
 * soit toujours rempli se reconnaît à sa trace : un relevé ou de l'XP Steam (seuls les comptes qui partageaient en ont) et un
 * partage aujourd'hui éteint. Le jeu lu sur Discord (R12) écrit dans les mêmes tables sous son propre accord : il ne compte pas
 * (ses lignes n'ont jamais de `lastSampleAt`). Sans trace, une coupure est indiscernable d'un compte qui n'a jamais choisi.
 */
export const STEAM_SHARE_NEVER_CUT_WHERE = {
  steamShareRefusedAt: null,
  OR: [
    { steamPlayXpEnabled: true },
    {
      steamPlayDays: { none: { lastSampleAt: { not: null } } },
      xpEvents: { none: { reason: "STEAM_PLAY", OR: [{ createdAt: { lt: DISCORD_PLAY_SINCE } }, { sourceId: { startsWith: "party:" } }] } },
    },
  ],
} satisfies Prisma.UserWhereInput;
