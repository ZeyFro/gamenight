import type { CardRarity } from "@prisma/client";

/**
 * Libellés et couleurs des raretés de CARTES : source unique des écrans cartes, boosters et missions. Module pur, utilisable côté client.
 * (Les raretés de badges, avec d'autres libellés, sont dans `badge-rarity.ts`.)
 */
export interface RarityDisplay {
  label: string;
  /** Couleur saturée : halo, bordure, fond. Jamais du texte. */
  ink: string;
  /** Teinte claire : texte et filets, sur fond sombre seulement. */
  light: string;
}

/** Ordre croissant, le même que `RARITIES` (vérifié par test) : l'importer d'ici évite les règles serveur dans le client. */
export const RARITY_ORDER = ["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC", "SUMMIT"] as const satisfies readonly CardRarity[];

export const RARITY_DISPLAY: Readonly<Record<CardRarity, RarityDisplay>> = {
  COMMON: { label: "Commune", ink: "#a7afc3", light: "#f1f7ff" },
  RARE: { label: "Rare", ink: "#1a76ff", light: "#77f5ff" },
  EPIC: { label: "Épique", ink: "#8c31fb", light: "#eba8ff" },
  LEGENDARY: { label: "Légendaire", ink: "#f78a1f", light: "#ffeaa6" },
  MYTHIC: { label: "Mythique", ink: "#fa263e", light: "#ffbb55" },
  SUMMIT: { label: "Sommet", ink: "#ad65ff", light: "#ffbff8" },
};

export function rarityLabel(rarity: CardRarity): string {
  return RARITY_DISPLAY[rarity].label;
}

/** Rang croissant, de 0 (Commune) à 5 (Sommet). */
export function rarityRank(rarity: CardRarity): number {
  return RARITY_ORDER.indexOf(rarity);
}

/** Variables CSS `--rarity-ink` et `--rarity-light`, à poser en `style`. */
export function rarityStyle(rarity: CardRarity): Record<`--rarity-${string}`, string> {
  const { ink, light } = RARITY_DISPLAY[rarity];
  return { "--rarity-ink": ink, "--rarity-light": light };
}
