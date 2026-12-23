import type { CardRarity } from "@prisma/client";

/**
 * Règles pures de l'album du TCG (T06, PR 1 : lecture seule). Aucune valeur de jeu ici : seulement l'ordre d'affichage, le
 * calcul de complétion et la pagination.
 *
 * Choix documentés (à valider par Maxime en lisant) :
 *  - Le DÉNOMINATEUR de la complétion = les cartes ACTIVES du catalogue. Une carte désactivée n'ajoute jamais de case à remplir.
 *  - Une carte DÉSACTIVÉE mais possédée reste affichée (`active: false`) : on ne fait jamais disparaître ce qu'un joueur a gagné.
 *    Elle ne compte NI au numérateur NI au dénominateur (sinon une désactivation ferait baisser ou dépasser 100 %).
 *  - Le pourcentage est arrondi à l'entier INFÉRIEUR : « 100 % » signifie vraiment complet.
 */

/** Ordre croissant des raretés (même ordre que l'enum Prisma `CardRarity`). Mythique et Sommet (T02) en dernier. */
export const ALBUM_RARITY_ORDER: readonly CardRarity[] = ["COMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC", "SUMMIT"];

export function rarityRank(rarity: CardRarity): number {
  return ALBUM_RARITY_ORDER.indexOf(rarity);
}

export function isAlbumRarity(value: unknown): value is CardRarity {
  return typeof value === "string" && (ALBUM_RARITY_ORDER as readonly string[]).includes(value);
}

/** Taille de page par défaut et plafond (le catalogue prévu fait environ 780 cartes). */
export const ALBUM_DEFAULT_LIMIT = 60;
export const ALBUM_MAX_LIMIT = 200;

export function normalizeAlbumPaging(limit?: number, offset?: number): { limit: number; offset: number } {
  const l = Number.isFinite(limit) ? Math.trunc(limit as number) : ALBUM_DEFAULT_LIMIT;
  const o = Number.isFinite(offset) ? Math.trunc(offset as number) : 0;
  return { limit: Math.min(ALBUM_MAX_LIMIT, Math.max(1, l)), offset: Math.max(0, o) };
}

export interface AlbumEntry {
  cardId: string;
  code: string;
  name: string;
  rarity: CardRarity;
  setCode: string;
  /** `false` : carte retirée du catalogue actif, affichée seulement parce que le joueur la possède. */
  active: boolean;
  /** 0 = non possédée. */
  quantity: number;
  owned: boolean;
  /** Données libres du catalogue (illustration, citation…) : lues pour l'affichage, jamais interprétées par le moteur. */
  metadata: unknown;
}

export interface CompletionCount {
  owned: number;
  total: number;
  /** Entier de 0 à 100, arrondi vers le bas ; 0 si le catalogue est vide. */
  percent: number;
}

export interface AlbumTotals {
  byRarity: Record<CardRarity, CompletionCount>;
  overall: CompletionCount;
}

export function completionPercent(owned: number, total: number): number {
  if (total <= 0 || owned <= 0) return 0;
  return Math.min(100, Math.floor((owned * 100) / total));
}

function count(owned: number, total: number): CompletionCount {
  return { owned, total, percent: completionPercent(owned, total) };
}

/** Totaux par rareté puis global, à partir des décomptes de cartes ACTIVES (catalogue) et de cartes actives POSSÉDÉES (au moins 1 exemplaire). */
export function buildAlbumTotals(
  activeByRarity: Partial<Record<CardRarity, number>>,
  ownedActiveByRarity: Partial<Record<CardRarity, number>>,
): AlbumTotals {
  const byRarity = {} as Record<CardRarity, CompletionCount>;
  let owned = 0;
  let total = 0;
  for (const rarity of ALBUM_RARITY_ORDER) {
    const t = activeByRarity[rarity] ?? 0;
    // Une carte possédée est forcément une carte du catalogue actif : on borne par sécurité.
    const o = Math.min(ownedActiveByRarity[rarity] ?? 0, t);
    byRarity[rarity] = count(o, t);
    owned += o;
    total += t;
  }
  return { byRarity, overall: count(owned, total) };
}

/** Tri de l'album : rareté croissante puis code (comparaison binaire stable, indépendante de la locale). */
export function compareAlbumEntries(a: Pick<AlbumEntry, "rarity" | "code">, b: Pick<AlbumEntry, "rarity" | "code">): number {
  const byRarity = rarityRank(a.rarity) - rarityRank(b.rarity);
  if (byRarity !== 0) return byRarity;
  return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
}

export interface AlbumRarityGroup {
  rarity: CardRarity;
  entries: AlbumEntry[];
}

/** Regroupe des entrées par rareté (ordre croissant) ; les raretés sans entrée sont omises. Ne modifie pas l'entrée. */
export function groupAlbumByRarity(entries: readonly AlbumEntry[]): AlbumRarityGroup[] {
  const sorted = [...entries].sort(compareAlbumEntries);
  const groups: AlbumRarityGroup[] = [];
  for (const entry of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.rarity === entry.rarity) last.entries.push(entry);
    else groups.push({ rarity: entry.rarity, entries: [entry] });
  }
  return groups;
}
