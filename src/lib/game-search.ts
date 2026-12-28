/**
 * Chantier sélecteur de jeu (création de tournoi) — logique de recherche
 * PURE (aucun accès DB/IGDB ici), extraite pour être testable sans mock :
 * filtrage local insensible à la casse/aux accents, et dédoublonnage des
 * résultats IGDB déjà présents dans la bibliothèque commune (par
 * `igdbId`, seul identifiant fiable — deux jeux peuvent avoir un nom
 * proche sans être le même titre).
 */

import { expandGameSearchQuery } from "@/lib/game-search-aliases";

export interface LocalGameOption {
  id: string;
  name: string;
  igdbId: number | null;
}

/** Signes de marque que Steam colle aux titres (« Battlefield™ 6 »). */
const TRADEMARK_SIGNS = /[™®©℠]/g;

/** Premier mot d'un titre, avant tout signe de marque : présélection en base des autres écritures du même jeu. */
export function gameNamePrefix(name: string): string {
  return name.trim().split(/[\s™®©℠]+/)[0];
}

/** Aplatit casse, diacritiques et signes de marque ("Pokémon" / "pokemon" doivent matcher). */
export function normalizeForSearch(value: string): string {
  return value
    .replace(TRADEMARK_SIGNS, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Jeux déjà dans l'appli dont le nom contient la recherche (substring,
 * insensible casse/accents). Requête vide : tous les jeux. Une requête qui
 * correspond exactement à un alias connu (« CS2 », « LoL »…) matche aussi le
 * nom développé (`expandGameSearchQuery`) : comportement inchangé pour toute
 * requête sans alias.
 */
export function filterLocalGames<T extends { name: string }>(games: T[], query: string): T[] {
  const terms = gameSearchTerms(query);
  if (terms.length === 0) return games;
  return games.filter((g) => matchesTerms(g.name, terms));
}

/** Termes normalisés d'une recherche de jeu : la saisie et, si c'est un alias connu, son nom développé. */
export function gameSearchTerms(query: string): string[] {
  return expandGameSearchQuery(query).map(normalizeForSearch).filter((t) => t.length > 0);
}

const matchesTerms = (text: string, terms: string[]) => {
  const normalized = normalizeForSearch(text);
  return terms.some((t) => normalized.includes(t));
};

/** Un texte (nom de jeu, éventuellement suivi d'autres mots) correspond-il à la recherche, alias compris ? Requête vide : oui. */
export function matchesGameSearch(text: string, query: string): boolean {
  const terms = gameSearchTerms(query);
  return terms.length === 0 || matchesTerms(text, terms);
}

/**
 * Retire des résultats IGDB tout candidat dont l'`igdbId` correspond déjà
 * à un jeu de la biblio commune — évite d'afficher le même jeu sous "Dans
 * l'application" ET "Résultats IGDB" (sélectionner l'une ou l'autre entrée
 * doit de toute façon résoudre vers la même ligne `Game`, cf.
 * `resolveIgdbGameAction`, mais les lister deux fois prêterait à
 * confusion).
 */
export function excludeLocalIgdbIds<T extends { igdbId: number }>(
  candidates: T[],
  localIgdbIds: ReadonlySet<number>
): T[] {
  return candidates.filter((c) => !localIgdbIds.has(c.igdbId));
}

/** Identifiants externes connus d'une ligne `Game` (tous deux uniques en base, mais chacun peut être nul). */
export interface GameExternalIds {
  igdbId?: number | null;
  steamAppId?: number | null;
}

/**
 * Deux lignes de la biblio désignent-elles le même jeu ? Le nom seul ne
 * tranche jamais : on ne replie que si aucun identifiant externe connu ne
 * contredit l'autre ligne. Une ligne importée de Steam (`steamAppId`, `igdbId`
 * nul) et sa fiche IGDB (`igdbId`, `steamAppId` nul) sont donc bien le même
 * jeu, alors que deux fiches IGDB distinctes portant le même titre (remake,
 * réédition) restent deux jeux différents.
 */
function isSameGame(a: GameExternalIds, b: GameExternalIds): boolean {
  if (a.igdbId != null && b.igdbId != null) return a.igdbId === b.igdbId;
  if (a.steamAppId != null && b.steamAppId != null) return a.steamAppId === b.steamAppId;
  return true;
}

/** Clé de comparaison d'un titre : casse/accents aplatis, espaces réduits. */
function gameNameKey(name: string): string {
  return normalizeForSearch(name).replace(/\s+/g, " ");
}

/**
 * Bibliothèque d'une personne sans doublon VISIBLE (constat du 03/12/2026 : un même jeu s'y affichait deux
 * fois, une fiche IGDB et une fiche Steam). Même règle que les sélecteurs — nom normalisé et identifiants
 * externes compatibles — mais on préfère la fiche reliée à Steam quand les deux existent : elle porte
 * l'`appid` utilisé par la fiche jeu, les prix et la mesure Tower. Aucune donnée n'est supprimée.
 */
export function uniqueLibraryGames<T extends { name: string } & GameExternalIds>(games: readonly T[]): T[] {
  const steamFirst = [...games].sort((a, b) => Number(b.steamAppId != null) - Number(a.steamAppId != null));
  return uniqueGameOptions(steamFirst);
}

/**
 * Nombre de jeux communs à deux bibliothèques DÉJÀ dédoublonnées : même ligne d'abord, sinon même règle que le
 * dédoublonnage (la fiche Steam de l'un et la fiche IGDB de l'autre sont le même jeu). Chaque ligne ne sert qu'une fois.
 */
export function matchLibraries<T extends { id: string; name: string } & GameExternalIds>(mine: readonly T[], theirs: readonly T[]): T[] {
  const left = new Map(theirs.map((game) => [game.id, game]));
  const common = mine.filter((game) => left.delete(game.id));
  const matched = new Set(common.map((game) => game.id));
  for (const game of mine) {
    if (matched.has(game.id)) continue;
    const other = [...left.values()].find((candidate) => gameNameKey(candidate.name) === gameNameKey(game.name) && isSameGame(game, candidate));
    if (other) {
      left.delete(other.id);
      common.push(game);
    }
  }
  return common;
}

/**
 * Options d'un sélecteur de jeux sans doublon VISIBLE : replie les lignes qui
 * désignent le même jeu (même nom normalisé, identifiants externes
 * compatibles) sur la PREMIÈRE rencontrée. C'est son `id` que le formulaire
 * soumet, donc l'ordre d'entrée doit être stable (nom puis id) pour que la
 * création garde toujours le même jeu. Ne modifie ni les lignes ni le tableau
 * reçu : aucune fusion de jeux en base.
 */
export function uniqueGameOptions<T extends { name: string } & GameExternalIds>(games: readonly T[]): T[] {
  const kept: T[] = [];
  const byName = new Map<string, T[]>();
  for (const game of games) {
    const key = gameNameKey(game.name);
    const sameName = byName.get(key) ?? [];
    if (sameName.some((existing) => isSameGame(existing, game))) continue;
    sameName.push(game);
    byName.set(key, sameName);
    kept.push(game);
  }
  return kept;
}

/**
 * Tous les ids qui désignent le même jeu que `selectedId` (même nom normalisé,
 * identifiants externes compatibles). Sert aux FILTRES : une annonce peut
 * avoir été publiée sur la ligne que le sélecteur replie ; filtrer sur le seul
 * id affiché la rendrait invisible. Une ligne inconnue, ou deux éditions
 * réellement distinctes, ne renvoient que `selectedId` — jamais un autre jeu.
 */
export function equivalentGameIds<T extends { id: string; name: string } & GameExternalIds>(
  games: readonly T[],
  selectedId: string
): string[] {
  const selected = games.find((game) => game.id === selectedId);
  if (!selected) return [selectedId];
  const key = gameNameKey(selected.name);
  return games
    .filter((game) => gameNameKey(game.name) === key && isSameGame(selected, game))
    .map((game) => game.id);
}
