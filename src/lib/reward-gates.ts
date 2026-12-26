import { isClosedDuoReward } from "@/lib/friend-card-rules";
import type { ProfileCosmetic } from "@/lib/profile-cosmetics";
import { isSeasonPassEnabled } from "@/lib/season-pass/config";
import { seasonPassRewards } from "@/lib/season-pass/rules";
import { isClosedAlbumReward } from "@/lib/tcg/album-reward-service";
import { getTowerSchoolSeason } from "@/lib/tower-challenge-seasons";
import { isTowerCosmeticsEnabled } from "@/lib/tower-cosmetics-flag";

/**
 * Récompense qui ne peut pas être gagnée en ce moment (interrupteur éteint, album fermé, saison du pass passée, carte d'amitié éteinte) : à ne pas annoncer
 * à qui ne l'a pas. Qui la possède déjà la garde, la porte et la montre.
 */
export function isClosedReward(item: Pick<ProfileCosmetic, "id" | "acquisition">, now: Date = new Date()): boolean {
  if (isClosedAlbumReward(item)) return true;
  if (isClosedDuoReward(item)) return true;
  const gate = item.acquisition.mode === "EARNED" ? item.acquisition.gate : undefined;
  if (gate === "towerCosmetics") return !isTowerCosmeticsEnabled();
  if (gate === "seasonPass") return !isSeasonPassEnabled() || !seasonPassRewards(getTowerSchoolSeason(now)).some((reward) => reward.kind === "COSMETIC" && reward.itemId === item.id);
  return false;
}
