import { postToCommunity } from "@/lib/community-announce";
import type { DiscordEmbed } from "@/lib/discord";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { isTcgEnabled } from "@/lib/tcg/config";
import type { CardView } from "@/lib/tcg/card-view";
import { RARITY_DISPLAY, rarityLabel, rarityRank } from "@/lib/tcg/rarity-display";

/**
 * T08 : annonce publique d'une carte Mythique ou Sommet tirée d'un booster. Interrupteur `TCG_RARE_PULL_ANNOUNCE_ENABLED`
 * (exactement `true`, éteint par défaut), en plus de `TCG_ENABLED`.
 * - Aucun ping : le texte est dans l'encart (Discord n'y notifie personne) et le pseudo est écrit en clair, jamais mentionné.
 * - Ni le nom ni l'image de la carte : pour ceux à qui elle manque, elle reste un simple nombre dans l'album.
 */

type RareCard = Pick<CardView, "rarity" | "game">;

export function isRarePullAnnounceEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.TCG_RARE_PULL_ANNOUNCE_ENABLED === "true" && isTcgEnabled();
}

/** Cartes à annoncer, la plus rare d'abord. Vide si l'interrupteur est éteint ou s'il n'y a ni Mythique ni Sommet. */
export function rarePullToAnnounce(cards: readonly RareCard[]): RareCard[] {
  if (!isRarePullAnnounceEnabled()) return [];
  return cards.filter(({ rarity }) => rarity === "MYTHIC" || rarity === "SUMMIT").sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity));
}

/** Un pseudo Discord est libre : ni mise en forme, ni lien, ni mention possible. */
function plainName(name: string): string {
  return name.replace(/\s+/g, " ").replace(/[\\*_~`|<>@#:[\]()]/g, "\\$&");
}

export function buildRarePullEmbed(playerName: string, cards: readonly RareCard[]): DiscordEmbed {
  const [best] = cards;
  const describe = ({ rarity, game }: RareCard) => `**${rarityLabel(rarity)}**${game ? ` (${game})` : ""}`;
  const pulled = cards.length === 1 ? `une carte ${describe(best)}` : `${cards.length} cartes d'exception : ${cards.map(describe).join(", ")}`;
  return {
    title: `${best.rarity === "SUMMIT" ? "👑" : "✨"} Carte ${rarityLabel(best.rarity)}\u00a0!`,
    description: `**${plainName(playerName)}** vient de tirer ${pulled} dans un booster.`,
    color: Number.parseInt(RARITY_DISPLAY[best.rarity].ink.slice(1), 16),
  };
}

/** À appeler après l'ouverture, hors de sa transaction : une panne d'annonce est journalisée et ne coûte jamais une carte. */
export async function announceRarePull(userId: string, communityId: string, cards: readonly RareCard[]): Promise<void> {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { discordName: true } });
    if (!user) return;
    const sent = await postToCommunity(communityId, buildRarePullEmbed(user.discordName, cards));
    if (!sent.ok) logger.warn("tcg-rare-pull", "Annonce de carte rare non envoyée.", { reason: sent.error });
  } catch (error) {
    logger.error("tcg-rare-pull", error);
  }
}
