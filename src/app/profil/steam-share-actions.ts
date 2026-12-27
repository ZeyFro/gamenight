"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { getDefaultCommunityId } from "@/lib/default-community";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { importSteamLibrary, steamPrivacySettingsUrl } from "@/lib/steam";
import { canAskSteamShare, isSteamSharePromptEnabled, steamShareBenefits } from "@/lib/steam-share-prompt";

/** R06 : chaque action relit l'interrupteur et ne touche que le compte de la session (aucun argument d'identité). */
async function askableUser() {
  // La session est lue en premier : c’est elle qui arrête une action pendant la pause, interrupteur allumé ou non.
  const user = await getCurrentUser();
  if (!isSteamSharePromptEnabled()) return null;
  return user && canAskSteamShare(user) ? user : null;
}

/** Réserve l'affichage : un seul appel gagne, sur tous les onglets et appareils. N'active rien. */
export async function claimSteamSharePrompt() {
  const user = await askableUser();
  if (!user?.steamId64 || !checkRateLimit(user.id, "claimSteamSharePrompt")) return null;
  const { count } = await prisma.user.updateMany({
    where: { id: user.id, steamPlayXpEnabled: false, steamShareRefusedAt: null, steamSharePromptShownAt: null },
    data: { steamSharePromptShownAt: new Date() },
  });
  if (count === 0) return null;
  const membership = await prisma.membership.findFirst({
    where: { userId: user.id, communityId: await getDefaultCommunityId(), status: "ACTIVE" }, select: { userId: true },
  });
  return { ...steamShareBenefits(Boolean(membership)), isPublic: user.steamPublic, privacyUrl: steamPrivacySettingsUrl(user.steamId64) };
}

/** « Partager mon activité » (même effet que le réglage du profil) ou « Non merci » (plus jamais redemandé). */
export async function answerSteamShare(choice: "share" | "refuse"): Promise<boolean> {
  if (choice !== "share" && choice !== "refuse") return false;
  const user = await askableUser();
  if (!user || !checkRateLimit(user.id, "answerSteamShare")) return false;
  if (choice === "share" && !user.steamPublic) return false;
  await prisma.user.update({
    where: { id: user.id },
    data: choice === "share" ? { steamPlayXpEnabled: true } : { steamShareRefusedAt: new Date() },
  });
  revalidatePath("/profil/parametres");
  return true;
}

/** Profil rendu public sur Steam : relit la bibliothèque (seule façon de le constater). N'active pas le partage. */
export async function recheckSteamPublic(): Promise<"public" | "private" | "unavailable" | "limited"> {
  const user = await askableUser();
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
