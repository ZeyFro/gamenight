import type { ProfileCosmetic } from "@/lib/profile-cosmetics";
import { isClosedDuoReward } from "@/lib/friend-card-rules";
import { isSeasonPassEnabled } from "@/lib/season-pass/config";
import { SEASON_PASS_COSMETICS } from "@/lib/season-pass/rules";
import { isClosedAlbumReward } from "@/lib/tcg/album-reward-service";
import { getTowerSchoolSeason } from "@/lib/tower-challenge-seasons";

/**
 * Cosmétiques de la Tour (V07), ÉTEINT par défaut : `TOWER_COSMETICS_ENABLED=true` (exactement) l'allume, avec
 * `PROFILE_CUSTOMIZATION_ENABLED`. Éteint : les cinq nouvelles pièces ne sont ni attribuées, ni annoncées.
 */
export function isTowerCosmeticsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.TOWER_COSMETICS_ENABLED === "true";
}

/**
 * Récompense qui ne peut pas être gagnée en ce moment (interrupteur éteint, album fermé, saison du pass passée) : à ne pas annoncer
 * à qui ne l'a pas. Qui la possède déjà la garde, la porte et la montre.
 */
export function isClosedReward(item: Pick<ProfileCosmetic, "id" | "acquisition">, now: Date = new Date()): boolean {
  if (isClosedAlbumReward(item) || isClosedDuoReward(item)) return true;
  const gate = item.acquisition.mode === "EARNED" ? item.acquisition.gate : undefined;
  if (gate === "towerCosmetics") return !isTowerCosmeticsEnabled();
  if (gate === "seasonPass") return !isSeasonPassEnabled() || !Object.values(SEASON_PASS_COSMETICS[getTowerSchoolSeason(now).name] ?? {}).includes(item.id);
  return false;
}
