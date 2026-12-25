import { AURA_RARITY_LABELS, getAura, type AuraRarity } from "@/lib/auras";
import type { ProfileCosmetic, ProfileCosmeticKind } from "@/lib/profile-cosmetics";

/** Les auras ont leur rareté dans le catalogue. Pour le reste, elle se déduit du prix ; un objet à gagner est Mythique. */
export function cosmeticRarity(item: ProfileCosmetic): AuraRarity {
  const aura = getAura(item.id);
  if (aura) return aura.rarity;
  if (item.rarity) return item.rarity;
  if (item.acquisition.mode !== "SHOP") return "MYTHIC";
  const { price } = item.acquisition;
  return price < 350 ? "COMMON" : price < 500 ? "RARE" : price < 750 ? "EPIC" : "LEGENDARY";
}
export const cosmeticRarityLabel = (item: ProfileCosmetic) => AURA_RARITY_LABELS[cosmeticRarity(item)];

export type StudioTab = { id: string; label: string; kinds: readonly ProfileCosmeticKind[] };
export const STUDIO_TABS: readonly StudioTab[] = [
  { id: "auras", label: "Auras", kinds: ["FRAME_FX"] },
  { id: "pseudos", label: "Couleurs", kinds: ["NAME_STYLE"] },
  { id: "polices", label: "Polices", kinds: ["NAME_FONT"] },
  { id: "titres", label: "Titres", kinds: ["PROFILE_TITLE"] },
  { id: "effets", label: "Effets", kinds: ["EFFECT", "ENTRANCE"] },
  { id: "themes", label: "Thèmes", kinds: ["CARD_THEME"] },
];
