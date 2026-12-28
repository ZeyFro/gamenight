import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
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

/** Compte à prévenir : Steam lié, jamais de refus, fenêtre jamais montrée (partage déjà allumé d'office ou pas encore). */
export function canAskSteamShare(user: { steamId64: string | null; steamShareRefusedAt: Date | null; steamSharePromptShownAt: Date | null }): boolean {
  return Boolean(user.steamId64) && !user.steamShareRefusedAt && !user.steamSharePromptShownAt;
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

/**
 * Partage allumé d'office, sans attendre une visite (décision de Maxime, 28/12 au soir) : appelé à chaque passage de
 * `steam-library-sync`. Membres ACTIFS d'une communauté ACTIVE seulement, jamais après un refus ou une ancienne coupure. La fenêtre
 * reste à montrer (`steamSharePromptShownAt` n'est pas touché) : la personne est prévenue à sa prochaine visite et peut refuser.
 */
export async function enableSteamShareByDefault(): Promise<number> {
  if (!isSteamSharePromptEnabled()) return 0;
  const { count } = await prisma.user.updateMany({
    where: {
      steamId64: { not: null }, steamPlayXpEnabled: false, steamShareRefusedAt: null, steamSharePromptShownAt: null,
      memberships: { some: { status: "ACTIVE", community: { status: "ACTIVE" } } },
      ...STEAM_SHARE_NO_PAST_CUT_WHERE,
    },
    data: { steamPlayXpEnabled: true },
  });
  return count;
}
