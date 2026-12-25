import { getProfileCosmetic, type ProfileCosmeticKind } from "@/lib/profile-cosmetics";
import { levelForXp, RANKS } from "@/lib/xp";
import { getShopItem, type CosmeticKind } from "@/lib/xp-shop";

/**
 * Rayons par grade (V08), ÉTEINTS par défaut : `GRADE_SHELVES_ENABLED=true` (exactement) les allume. Le grade vient du niveau à vie
 * sur CE serveur (`xpLifetime`, qui ne baisse jamais) : un rayon ouvert ne se referme pas. Seul l'ACHAT est fermé : ce qui est déjà
 * acheté, gagné ou attribué reste à soi et se porte. Docs : docs/RAYONS_PAR_GRADE.md.
 */
export function isGradeShelvesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.GRADE_SHELVES_ENABLED === "true";
}

export type ShelfKind = ProfileCosmeticKind | CosmeticKind;

/** Le SEUL endroit qui dit quel grade ouvre quoi. Les types d'un même onglet de la boutique ont le même grade (test). */
export const SHELF_GRADES: Record<ShelfKind, string> = {
  PROFILE_TITLE: "Bronze", TITLE: "Bronze",
  NAME_STYLE: "Argent", COLOR: "Argent",
  FRAME_FX: "Or", FRAME: "Or",
  NAME_FONT: "Platine",
  EFFECT: "Diamant", ENTRANCE: "Diamant",
  CARD_THEME: "Légende", BANNER_FX: "Légende",
};

export type ClosedShelf = { grade: string; level: number };

/** `null` : rayon ouvert, ou interrupteur éteint. */
export function closedShelf(kind: ShelfKind, xpLifetime: number): ClosedShelf | null {
  if (!isGradeShelvesEnabled()) return null;
  const rank = RANKS.find(({ name }) => name === SHELF_GRADES[kind])!;
  return levelForXp(xpLifetime) >= rank.minLevel ? null : { grade: rank.name, level: rank.minLevel };
}

/** Même règle, à partir de l'identifiant d'un article de la boutique. Un identifiant inconnu est refusé ailleurs. */
export function closedShelfForItem(itemId: string, xpLifetime: number): ClosedShelf | null {
  const kind = getShopItem(itemId)?.kind ?? getProfileCosmetic(itemId)?.kind;
  return kind ? closedShelf(kind, xpLifetime) : null;
}

export const shelfOpensAt = ({ grade, level }: ClosedShelf) => `S’ouvre au grade ${grade} (niveau ${level}).`;
