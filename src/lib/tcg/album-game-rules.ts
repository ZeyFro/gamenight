import type { CardRarity } from "@prisma/client";
import { ALBUM_RARITY_ORDER, buildAlbumTotals, type CompletionCount } from "@/lib/tcg/album-rules";

/**
 * Album PAR JEU, règles pures. Un jeu = un `Card.setCode` (clé stable, écrite par l'import). Les cartes manquantes n'existent ici que sous
 * forme de NOMBRES : ces fonctions ne reçoivent que des décomptes, jamais une carte non possédée.
 *
 * Règle de décompte inchangée (`album-rules.ts`) : total = cartes ACTIVES, exclusives comprises ; une carte retirée du catalogue mais
 * possédée reste affichée et ne compte ni dans `owned` ni dans `total` (jamais plus de 100 %).
 * Les exclusives comptent dans le 100 % (décision du propriétaire, 22/12/2026) : `missingExclusive` dit combien il en manque, par jeu et
 * au total seulement (jamais par rareté), pour expliquer pourquoi les boosters ne suffisent pas.
 */

/** Cartes sans `setCode` : regroupées sous cette clé. */
export const OTHER_GAME_KEY = "autres";
const OTHER_GAME_NAME = "Autres cartes";

export function albumGameKey(setCode: string): string {
  return setCode === "" ? OTHER_GAME_KEY : setCode;
}

/** `setCode` couverts par une clé de jeu (inverse de `albumGameKey`). */
export function setCodesOfGame(key: string): string[] {
  return key === OTHER_GAME_KEY ? [OTHER_GAME_KEY, ""] : [key];
}

export interface AlbumCount extends CompletionCount {
  missing: number;
}

export interface AlbumRarityCount extends AlbumCount {
  rarity: CardRarity;
}

export interface AlbumGame {
  key: string;
  name: string;
  completion: AlbumCount;
  /** Cartes exclusives manquantes, déjà comprises dans `completion.missing` : ni boosters ni fabrication ne les donnent. */
  missingExclusive: number;
  /** Raretés présentes au catalogue du jeu, de la plus commune à la plus rare. */
  byRarity: AlbumRarityCount[];
  /** Cartes possédées qui ne sont plus au catalogue, hors décompte. */
  retiredOwned: number;
}

/** Décompte du catalogue actif vu par un membre, une ligne par (setCode, rareté, nom de jeu). Lu par `catalogue-counts.ts`. */
export interface CatalogueCount {
  setCode: string;
  rarity: CardRarity;
  game: string | null;
  count: number;
  /** Manquantes exclusives. */
  missingExclusive: number;
  /** Manquantes non exclusives : obtenues en booster et, si la rareté a un barème, fabricables. */
  missingRegular: number;
}

export interface OwnedCount {
  setCode: string;
  rarity: CardRarity;
  active: boolean;
  game: string | null;
}

export function withMissing(count: CompletionCount): AlbumCount {
  return { ...count, missing: count.total - count.owned };
}

type RarityCounts = Partial<Record<CardRarity, number>>;

function add(counts: RarityCounts, rarity: CardRarity, amount: number): void {
  counts[rarity] = (counts[rarity] ?? 0) + amount;
}

/** Nom le plus fréquent (à égalité, ordre alphabétique) ; sans nom, la clé elle-même. */
function gameName(key: string, names: ReadonlyMap<string, number>): string {
  const [best] = [...names].sort(([a, countA], [b, countB]) => countB - countA || (a < b ? -1 : 1));
  return best?.[0] ?? (key === OTHER_GAME_KEY ? OTHER_GAME_NAME : key);
}

/** Jeux avec au moins une carte au catalogue ou une carte possédée, triés par nom. Un jeu importé mais pas encore activé n'apparaît pas. */
export function buildAlbumGames(catalogue: readonly CatalogueCount[], owned: readonly OwnedCount[]): AlbumGame[] {
  const games = new Map<string, { active: RarityCounts; owned: RarityCounts; retired: number; missingExclusive: number; names: Map<string, number> }>();
  const gameOf = (setCode: string) => {
    const key = albumGameKey(setCode);
    let game = games.get(key);
    if (!game) games.set(key, (game = { active: {}, owned: {}, retired: 0, missingExclusive: 0, names: new Map() }));
    return game;
  };
  for (const row of catalogue) {
    const game = gameOf(row.setCode);
    add(game.active, row.rarity, row.count);
    game.missingExclusive += row.missingExclusive;
    const name = row.game?.trim();
    if (name) game.names.set(name, (game.names.get(name) ?? 0) + row.count);
  }
  for (const card of owned) {
    const game = gameOf(card.setCode);
    if (card.active) add(game.owned, card.rarity, 1);
    else {
      game.retired += 1;
      // Une carte active est déjà comptée au catalogue : seules les cartes retirées peuvent encore apporter un nom.
      if (card.game) game.names.set(card.game, (game.names.get(card.game) ?? 0) + 1);
    }
  }
  return [...games].map(([key, game]) => {
    const totals = buildAlbumTotals(game.active, game.owned);
    return {
      key,
      name: gameName(key, game.names),
      completion: withMissing(totals.overall),
      missingExclusive: game.missingExclusive,
      byRarity: ALBUM_RARITY_ORDER.filter((rarity) => totals.byRarity[rarity].total > 0).map((rarity) => ({ rarity, ...withMissing(totals.byRarity[rarity]) })),
      retiredOwned: game.retired,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "fr") || (a.key < b.key ? -1 : 1));
}

/**
 * Jeux complets : aucune carte active manquante, exclusives comprises, soit `completion.missing === 0` pour l'album affiché. « Autres
 * cartes » n'est pas un jeu : ce groupe ne se complète pas.
 */
export function completeGameKeys(catalogue: readonly CatalogueCount[]): string[] {
  const missing = new Map<string, number>();
  for (const row of catalogue) {
    const key = albumGameKey(row.setCode);
    missing.set(key, (missing.get(key) ?? 0) + row.missingExclusive + row.missingRegular);
  }
  return [...missing].filter(([key, count]) => key !== OTHER_GAME_KEY && count === 0).map(([key]) => key).sort();
}

/** Total de tous les jeux. */
export function sumAlbumGames(games: readonly AlbumGame[]): AlbumCount {
  const active: RarityCounts = {};
  const owned: RarityCounts = {};
  for (const game of games) for (const row of game.byRarity) {
    add(active, row.rarity, row.total);
    add(owned, row.rarity, row.owned);
  }
  return withMissing(buildAlbumTotals(active, owned).overall);
}

/** Un booster peut encore remplir cet album. Faux quand tout ce qui est au catalogue est exclusif et manquant : rien ne sort d'un booster. */
export function boostersFill({ completion, missingExclusive }: Pick<AlbumGame, "completion" | "missingExclusive">): boolean {
  return completion.total > missingExclusive;
}

export function sumMissingExclusive(games: readonly Pick<AlbumGame, "missingExclusive">[]): number {
  return games.reduce((sum, game) => sum + game.missingExclusive, 0);
}
