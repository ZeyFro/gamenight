import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { queueRankRoleWithdrawals } from "@/lib/discord-rank-roles";
import { enqueueForumRemovalsForUser } from "@/lib/player-classified-forum";

export type ProfileVisibilityValue = "COMMUNITY" | "HIDDEN";

/**
 * Visibilité du profil (cahier §12.3). OFF par défaut : actif seulement si la valeur vaut exactement `true`.
 * Éteint, aucune requête ne touche la table `UserProfileVisibility` et tous les profils restent visibles
 * comme avant.
 */
export function isProfileVisibilityEnabled(): boolean {
  return process.env.PROFILE_VISIBILITY_ENABLED === "true";
}

/**
 * Condition à ajouter aux requêtes de découverte (liste des potes, fiche d'un pote) : exclut les profils
 * masqués par leur propriétaire. Vide si le drapeau est éteint. Ne s'applique jamais à son propre profil
 * (l'appelant l'exclut déjà ou court-circuite).
 */
export function profileVisibilityWhere(): Prisma.UserWhereInput {
  if (!isProfileVisibilityEnabled()) return {};
  return { NOT: { profileVisibility: { is: { visibility: "HIDDEN" } } } };
}

/** Texte du réglage (/potes). Le masquage ne cache que la découverte : les listes « inviter » gardent le nom, et le réglage le dit (#1173). */
export function profileVisibilityText(visibility: ProfileVisibilityValue): string {
  return visibility === "HIDDEN"
    ? "Ton profil est masqué : les autres membres ne le trouvent pas dans Potes et ne peuvent pas ouvrir ta fiche. Ils peuvent quand même t’inviter à une soirée ou dans une famille : ton nom reste dans ces listes."
    : "Ton profil est visible par les membres de ta communauté. Le masquer te retire de Potes, mais ton nom reste dans les listes d’invitation (soirées, familles).";
}

export async function getProfileVisibility(userId: string): Promise<ProfileVisibilityValue> {
  const row = await prisma.userProfileVisibility.findUnique({ where: { userId }, select: { visibility: true } });
  return row?.visibility ?? "COMMUNITY";
}

export async function setProfileVisibility(userId: string, visibility: ProfileVisibilityValue): Promise<"saved" | "unavailable"> {
  if (!isProfileVisibilityEnabled()) return "unavailable";
  await prisma.userProfileVisibility.upsert({
    where: { userId },
    create: { userId, visibility },
    update: { visibility },
  });
  // D3 : masquer son profil retire IMMÉDIATEMENT (file) les fils forum déjà créés pour ses annonces ; le balayage du cron rattrape un échec.
  if (visibility === "HIDDEN" && (await enqueueForumRemovalsForUser(userId)) > 0) {
    logger.warn("profile-visibility", "Suppression des fils forum non enfilée : le balayage du cron la rattrapera.", {});
  }
  // E04 : les rôles Discord de rang et de grade partent aussi. Le choix est déjà enregistré : un échec est journalisé, la tâche planifiée rattrape.
  if (visibility === "HIDDEN") {
    try {
      await queueRankRoleWithdrawals(userId);
    } catch (error) {
      logger.error("profile-visibility", error, { task: "retrait des rôles Discord" });
      persistServerError("profile-visibility", error);
    }
  }
  return "saved";
}
