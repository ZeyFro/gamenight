"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { steamPrivacySettingsUrl } from "@/lib/steam";
import { isSteamShareDefaultEnabled, needsSteamShareNotice, STEAM_SHARE_NEVER_CUT_WHERE, steamShareBenefits } from "@/lib/steam-share-prompt";

/** R06 : aucune action ne prend d'argument d'identité, seul le compte de la session est touché. La session est lue en premier. */
async function noticeUser() {
  const user = await getCurrentUser();
  if (!isSteamShareDefaultEnabled()) return null;
  return user && needsSteamShareNotice(user) ? user : null;
}

/** Contenu de l'information à afficher, ou null. N'écrit RIEN : le partage ne commence qu'une fois le message à l'écran. */
export async function getSteamShareNotice() {
  const user = await noticeUser();
  if (!user?.steamId64 || !checkRateLimit(user.id, "getSteamShareNotice")) return null;
  if ((await prisma.user.count({ where: { id: user.id, ...STEAM_SHARE_NEVER_CUT_WHERE } })) === 0) return null;
  const membership = await prisma.membership.findFirst({
    where: { userId: user.id, status: "ACTIVE", community: { status: "ACTIVE" } }, select: { userId: true },
  });
  return { ...steamShareBenefits(Boolean(membership)), isPublic: user.steamPublic, privacyUrl: steamPrivacySettingsUrl(user.steamId64) };
}

/** Appelée par la fenêtre une fois affichée : mémorise l'affichage et commence le partage (jamais après un refus). */
export async function confirmSteamShareNotice(): Promise<boolean> {
  const user = await noticeUser();
  if (!user || !checkRateLimit(user.id, "confirmSteamShareNotice")) return false;
  const { count } = await prisma.user.updateMany({
    where: { id: user.id, steamId64: { not: null }, steamShareInfoShownAt: null, ...STEAM_SHARE_NEVER_CUT_WHERE },
    data: { steamShareInfoShownAt: new Date(), steamPlayXpEnabled: true },
  });
  if (count === 0) return false;
  revalidatePath("/profil/jeux");
  return true;
}

/** « Ne pas partager » : toujours accepté (même interrupteur éteint), enregistré, plus jamais réactivé tout seul. */
export async function refuseSteamShare(): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user || !checkRateLimit(user.id, "refuseSteamShare")) return false;
  await prisma.user.update({
    where: { id: user.id },
    data: { steamPlayXpEnabled: false, steamNowPlaying: null, steamNowPlayingSeenAt: null, steamShareRefusedAt: new Date() },
  });
  revalidatePath("/profil/jeux");
  return true;
}
