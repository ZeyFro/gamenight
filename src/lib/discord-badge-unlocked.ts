import {
  ACCENT_COLOR,
  type DiscordEmbed,
  type PostToDiscordResult,
} from "@/lib/discord";
import { pickMessageTemplate } from "@/lib/message-templates";
import { RARITY_LABELS } from "@/lib/badge-rarity";
import { badgeLabel } from "@/lib/visible-labels";
import type { Badge, User } from "@prisma/client";
import { postToCommunity } from "@/lib/community-announce";

/**
 * Notifie Discord quand un user débloque un badge (PR 7/9) — même schéma
 * que `announceLevelUp` (une seule personne concernée, `{user}` toujours
 * un mention `<@id>`, pas de condition de silence : ce n'est pas un
 * rappel dont on peut se couper, c'est l'identité de la personne dont on
 * parle).
 */
/**
 * Contenu affiché pour un badge débloqué : le nom passe par `badgeLabel` (A16), comme dans
 * l'application. Sans ça, Discord affichait « Community leader » quand `/profil/badges` affichait
 * déjà « Pilier de la communauté » : même badge, deux libellés selon l'écran.
 * Fonction pure, exportée pour être testée sans base ni appel Discord.
 */
export function badgeUnlockedPayload(badge: Pick<Badge, "name" | "icon" | "description" | "rarity">) {
  const badgeName = badgeLabel(badge.name);
  const rarity = RARITY_LABELS[badge.rarity];
  return {
    badgeName,
    rarity,
    embed: {
      title: `${badge.icon} ${badgeName}`,
      description: badge.description,
      color: ACCENT_COLOR,
      fields: [{ name: "Rareté", value: rarity, inline: true }],
    } satisfies DiscordEmbed,
  };
}

export async function announceBadgeUnlocked(
  user: Pick<User, "discordId">,
  badge: Pick<Badge, "name" | "icon" | "description" | "rarity">,
  communityId: string | null,
): Promise<PostToDiscordResult> {
  const { badgeName, rarity, embed } = badgeUnlockedPayload(badge);

  const vars = {
    user: `<@${user.discordId}>`,
    badge_name: badgeName,
    badge_icon: badge.icon,
    rarity,
  };

  const message = await pickMessageTemplate("BADGE_UNLOCKED", vars);

  return postToCommunity(communityId, embed, message);
}
