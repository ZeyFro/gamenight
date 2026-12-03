import { prisma } from "@/lib/prisma";
import { ACCENT_COLOR, type DiscordEmbed, type PostToDiscordResult } from "@/lib/discord";
import { postToCommunity } from "@/lib/community-announce";
import { createNotifications } from "@/lib/notifications";
import { groupAchievementLabel } from "@/lib/visible-labels";
import type { GroupAchievement } from "@prisma/client";

/**
 * Annonce d'un trophée de GROUPE débloqué (Sprint 3 suite) — contrairement
 * à `announceBadgeUnlocked` (une seule personne concernée), tout le monde
 * est notifié ici : `createNotifications` en une seule requête batch pour
 * chaque membre du groupe, même schéma fixe (pas de `MessageTemplate`)
 * que les autres annonces "événement système" du chantier (roulette,
 * annulation…).
 */
/**
 * Libellé d'un trophée de groupe et contenu de son annonce : le nom passe par
 * `groupAchievementLabel` (A16), comme sur l'accueil et `/profil/lore`. Sans ça, Discord et le
 * centre de notifications annonçaient « Squad » / « Century » / « Full House » en anglais alors
 * que l'application affichait « Escouade » / « Centenaire » / « Tout le groupe ».
 * Fonction pure, exportée pour être testée sans base ni appel Discord.
 */
export function groupAchievementAnnouncement(
  achievement: Pick<GroupAchievement, "key" | "name" | "icon" | "description">,
) {
  const label = groupAchievementLabel(achievement);
  return {
    label,
    notificationTitle: `${achievement.icon} ${label}`,
    embed: {
      title: `${achievement.icon} Trophée débloqué : ${label} !`,
      description: achievement.description,
      color: ACCENT_COLOR,
    } satisfies DiscordEmbed,
  };
}

export async function announceGroupAchievementUnlocked(
  achievement: Pick<GroupAchievement, "key" | "name" | "icon" | "description">,
  communityId: string,
): Promise<PostToDiscordResult> {
  const { notificationTitle, embed } = groupAchievementAnnouncement(achievement);

  const users = await prisma.user.findMany({
    where: { memberships: { some: { communityId, status: "ACTIVE", community: { status: "ACTIVE" } } } },
    select: { id: true },
  });

  await createNotifications(
    users.map((u) => ({
      userId: u.id,
      communityId,
      type: "ACHIEVEMENT" as const,
      title: notificationTitle,
      message: achievement.description,
    }))
  );

  return postToCommunity(communityId, embed);
}
