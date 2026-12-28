"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { importSteamLibrary, steamPrivacySettingsUrl } from "@/lib/steam";
import { canAskSteamShare, isSteamSharePromptEnabled, STEAM_SHARE_NO_PAST_CUT_WHERE, steamShareBenefits } from "@/lib/steam-share-prompt";

/** R06 : chaque action relit l'interrupteur et ne touche que le compte de la session (aucun argument d'identité). */
async function linkedUser() {
  // La session est lue en premier : c’est elle qui arrête une action pendant la pause, interrupteur allumé ou non.
  const user = await getCurrentUser();
  if (!isSteamSharePromptEnabled()) return null;
  return user?.steamId64 ? user : null;
}

/**
 * Partage actif par défaut (décision de Maxime, 28/12) : la tâche Steam l'allume d'office (`enableSteamShareByDefault`) ; sinon il
 * s'allume ici, à l'ouverture de la fenêtre. Un seul appel gagne, sur tous les onglets et appareils. Jamais après un refus ou une coupure.
 */
export async function claimSteamSharePrompt() {
  const user = await linkedUser();
  if (!user?.steamId64 || !canAskSteamShare(user) || !checkRateLimit(user.id, "claimSteamSharePrompt")) return null;
  const { count } = await prisma.user.updateMany({
    where: { id: user.id, steamId64: { not: null }, steamShareRefusedAt: null, steamSharePromptShownAt: null, OR: [{ steamPlayXpEnabled: true }, STEAM_SHARE_NO_PAST_CUT_WHERE] },
    data: { steamPlayXpEnabled: true, steamSharePromptShownAt: new Date() },
  });
  if (count === 0) return null;
  revalidatePath("/profil/parametres");
  const membership = await prisma.membership.findFirst({
    where: { userId: user.id, status: "ACTIVE", community: { status: "ACTIVE" } }, select: { userId: true },
  });
  return { ...steamShareBenefits(Boolean(membership)), isPublic: user.steamPublic, privacyUrl: steamPrivacySettingsUrl(user.steamId64) };
}

/** « Ne pas partager » : coupe le partage, efface la présence « en jeu » et ne le rallume plus jamais tout seul. */
export async function refuseSteamShare(): Promise<boolean> {
  const user = await linkedUser();
  if (!user || !checkRateLimit(user.id, "refuseSteamShare")) return false;
  await prisma.user.update({
    where: { id: user.id },
    data: { steamPlayXpEnabled: false, steamNowPlaying: null, steamNowPlayingSeenAt: null, steamShareRefusedAt: new Date() },
  });
  revalidatePath("/profil/parametres");
  return true;
}

/** Profil rendu public sur Steam : relit la bibliothèque (seule façon de le constater). Ne touche pas au réglage. */
export async function recheckSteamPublic(): Promise<"public" | "private" | "unavailable" | "limited"> {
  const user = await linkedUser();
  if (!user?.steamId64) return "unavailable";
  if (!checkRateLimit(user.id, "reimportSteamLibrary")) return "limited";
  try {
    const result = await importSteamLibrary(user.id, user.steamId64);
    revalidatePath("/profil/parametres");
    return result.status === "private" ? "private" : "public";
  } catch (error) {
    logger.error("steam", error, { step: "share-prompt-recheck", userId: user.id });
    return "unavailable";
  }
}
