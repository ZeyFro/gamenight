/**
 * AURAS du profil : catalogue PUR (aucune I/O, importable côté navigateur). Une aura est un cosmétique de type `FRAME_FX`
 * (colonne `frameFxId`) dessiné DERRIÈRE la photo par `src/components/auras/AuraLayer.tsx`. Décoratif : aucun avantage de jeu.
 *
 * `source` dit d'où vient l'aura :
 * - `SHOP` : vendue par la boutique de la semaine SEULEMENT (jamais par la boutique permanente), au prix de sa rareté ;
 * - les autres se gagnent et ne se vendent jamais. Leur condition est dans `profile-cosmetics.ts` (`AURA_REWARDS`).
 */

export type AuraRarity = "COMMON" | "RARE" | "EPIC" | "LEGENDARY" | "MYTHIC" | "SUMMIT";
export type AuraSource = "SHOP" | "ACHIEVEMENT" | "SEASON" | "EVENT" | "COLLECTION" | "SUMMIT";

/** Mêmes libellés que la maquette V5.2. */
export const AURA_RARITY_LABELS: Record<AuraRarity, string> = {
  COMMON: "Commune", RARE: "Rare", EPIC: "Épique", LEGENDARY: "Légendaire", MYTHIC: "Mythique", SUMMIT: "Sommet",
};
export const AURA_SOURCE_LABELS: Record<AuraSource, string> = {
  SHOP: "Boutique de la semaine", ACHIEVEMENT: "Accomplissement", SEASON: "Saison", EVENT: "Événement", COLLECTION: "Collection", SUMMIT: "Sommet, à gagner",
};

/** Prix en XP d'une aura de boutique. Mythique et Sommet n'ont PAS de prix : elles ne peuvent pas être en vente. */
export const AURA_SHOP_PRICES = { COMMON: 400, RARE: 550, EPIC: 750, LEGENDARY: 1_000 } as const satisfies Partial<Record<AuraRarity, number>>;

type AuraBase = {
  name: string;
  description: string;
  /** Couleur `#rrggbb` de l'aura et du cercle d'XP. */
  color: string;
};
type AuraEntry = AuraBase & (
  | { source: "SHOP"; rarity: keyof typeof AURA_SHOP_PRICES }
  | { source: Exclude<AuraSource, "SHOP" | "SUMMIT">; rarity: Exclude<AuraRarity, "SUMMIT"> }
  | { source: "SUMMIT"; rarity: "SUMMIT" }
);

const AURA_TABLE = {
  // Les 8 auras de la maquette V5.2 (rareté, origine et couleur de la maquette).
  "aura-respiration": { name: "Respiration", description: "Ondes douces qui respirent autour de la photo.", color: "#cce6ff", rarity: "COMMON", source: "SHOP" },
  "aura-lucioles": { name: "Lucioles", description: "Quelques lucioles qui flottent et clignotent.", color: "#c1ff7f", rarity: "RARE", source: "ACHIEVEMENT" },
  "aura-ascension": { name: "Ascension", description: "Colonnes de lumière qui montent.", color: "#f9d695", rarity: "EPIC", source: "SEASON" },
  "aura-orage": { name: "Orage", description: "Éclairs qui jaillissent de la photo.", color: "#a5ccff", rarity: "EPIC", source: "EVENT" },
  "aura-maree": { name: "Marée", description: "Vagues qui s'enroulent.", color: "#63cde5", rarity: "RARE", source: "SHOP" },
  "aura-poussiere-cosmique": { name: "Poussière cosmique", description: "Galaxie spirale de poussière d'étoiles.", color: "#b286ff", rarity: "LEGENDARY", source: "COLLECTION" },
  "aura-eclipse": { name: "Éclipse", description: "Disque noir et couronne solaire.", color: "#ff8760", rarity: "MYTHIC", source: "SEASON" },
  "aura-singularite": { name: "Singularité", description: "Orbites de toutes les couleurs. L'aura du Sommet : elle se gagne, elle ne s'achète jamais.", color: "#ffb6ff", rarity: "SUMMIT", source: "SUMMIT" },
  // V07 et S01 : étage 90 de la Tour, paliers 10 et 30 du pass de la saison 1.
  "aura-derniere-marche": { name: "Dernière marche", description: "Un escalier en spirale monte jusqu'à la porte ouverte du sommet.", color: "#ffd98a", rarity: "LEGENDARY", source: "ACHIEVEMENT" },
  "aura-compagnon": { name: "Compagnon de saison", description: "Une petite boule de neige à oreilles, qui te suit partout et laisse ses traces.", color: "#a9dcff", rarity: "RARE", source: "SEASON" },
  "aura-comete": { name: "Comète", description: "Une comète fait le tour de ta photo, sa traîne derrière elle.", color: "#8fb4ff", rarity: "LEGENDARY", source: "SEASON" },
  // Lumière.
  "aura-aube": { name: "Aube", description: "Soleil qui se lève sur l'horizon.", color: "#ffc46b", rarity: "COMMON", source: "SHOP" },
  "aura-projecteurs": { name: "Projecteurs", description: "Deux faisceaux de scène qui se croisent.", color: "#fff1b8", rarity: "COMMON", source: "SHOP" },
  "aura-voiles-boreaux": { name: "Voiles boréaux", description: "Rubans de lumière polaire.", color: "#7dffb0", rarity: "RARE", source: "SHOP" },
  "aura-constellation": { name: "Constellation", description: "Étoiles reliées par un tracé.", color: "#dfe4ff", rarity: "RARE", source: "SHOP" },
  "aura-prisme": { name: "Prisme", description: "Un rayon blanc se sépare en arc-en-ciel.", color: "#ff9de6", rarity: "EPIC", source: "SHOP" },
  "aura-vitrail": { name: "Vitrail", description: "Rosace de verre coloré.", color: "#ffcf5c", rarity: "LEGENDARY", source: "SHOP" },
  // Particules.
  "aura-braises": { name: "Braises", description: "Braises qui s'envolent d'un foyer.", color: "#ff9a4d", rarity: "COMMON", source: "SHOP" },
  "aura-flocons": { name: "Flocons", description: "Six grands cristaux de neige.", color: "#a9ecff", rarity: "COMMON", source: "SHOP" },
  "aura-bulles": { name: "Bulles", description: "Bulles de savon qui remontent.", color: "#7ff0e6", rarity: "COMMON", source: "SHOP" },
  "aura-petales": { name: "Pétales", description: "Pétales de cerisier portés par le vent.", color: "#ffb3d1", rarity: "RARE", source: "SHOP" },
  "aura-pixels": { name: "Pixels", description: "La photo se désagrège en pixels.", color: "#39f0b5", rarity: "RARE", source: "SHOP" },
  "aura-meteores": { name: "Météores", description: "Pluie d'étoiles filantes.", color: "#7ab8ff", rarity: "EPIC", source: "SHOP" },
  // Énergie.
  "aura-frequence": { name: "Fréquence", description: "Barres de son qui vibrent en cercle.", color: "#ff5fd2", rarity: "RARE", source: "SHOP" },
  "aura-champ-de-force": { name: "Champ de force", description: "Bouclier d'alvéoles hexagonales.", color: "#5a9dff", rarity: "EPIC", source: "SHOP" },
  "aura-sceau-arcanique": { name: "Sceau arcanique", description: "Cercle d'invocation à six pointes.", color: "#ff6b84", rarity: "EPIC", source: "SHOP" },
  "aura-brasier-spectral": { name: "Brasier spectral", description: "Grandes flammes violettes.", color: "#a18bff", rarity: "LEGENDARY", source: "SHOP" },
} as const satisfies Record<`aura-${string}`, AuraEntry>;

export type AuraId = keyof typeof AURA_TABLE;
export type Aura = AuraEntry & { id: AuraId };

export const AURAS: readonly Aura[] = (Object.keys(AURA_TABLE) as AuraId[]).map((id) => ({ id, ...(AURA_TABLE[id] as AuraEntry) }));
const BY_ID: ReadonlyMap<string, Aura> = new Map(AURAS.map((aura) => [aura.id, aura]));

export function getAura(id: string | null | undefined): Aura | null {
  return id ? BY_ID.get(id) ?? null : null;
}

export function isAuraId(id: string | null | undefined): id is AuraId {
  return getAura(id) !== null;
}

/** Couleur `#rrggbb` de l'aura ; `null` si `id` n'est pas une aura (cadre, inconnu, vide) : l'appelant prend alors `var(--accent)`. */
export function auraColor(id: string | null | undefined): string | null {
  return getAura(id)?.color ?? null;
}
