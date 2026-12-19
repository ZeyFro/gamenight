import {
  TOWER_POPULAR_GAMES_CHALLENGES,
  TOWER_POPULAR_GAMES_LIST,
  TOWER_POPULAR_GAMES_STEAM_APP_IDS,
  type TowerPopularGameChallenge,
} from "@/lib/tower-challenge-popular-games-catalogue";
import {
  TOWER_CHALLENGE_GENRES,
  TOWER_CHALLENGE_GENRE_CATALOGUE,
  type TowerChallengeGenre,
  type TowerGenreChallenge,
} from "@/lib/tower-challenge-genre-catalogue";
import { TOWER_LEGACY_GENERIC_TITLES } from "@/lib/tower-challenge-legacy-titles";

/**
 * Tirage Tower (C029/C079) : branchement des catalogues #845 (défis par jeu précis) et #846 (défis par genre) dans
 * l'attribution solo et équipe, avec repli ordonné :
 *   1. un jeu possédé par le joueur (catalogue par jeu, appid Steam puis nom) ;
 *   2. un jeu gratuit (free-to-play ou offre gratuite en cours) ;
 *   3. un défi de genre, lié aux jeux du joueur ou à ses rôles de genre Discord ;
 *   4. « Un peu de tout » : n'importe quel genre, pour ne jamais rendre « Aucun défi n'est disponible ».
 *
 * Règles :
 * - jamais un jeu payant que le joueur ne possède pas : le catalogue par jeu n'est indexé que sur les jeux possédés
 *   (ou gratuits) ; un défi de genre ne nomme aucun jeu comme condition, seulement des exemples ;
 * - aucun ancien défi générique flou (`TOWER_LEGACY_GENERIC_TITLES`) n'est retenu, même si une réimportation l'a
 *   remis actif ;
 * - aucun doublon entre le catalogue par jeu et celui par genre (titres disjoints, vérifié par test).
 *
 * Module pur : aucune base, aucun appel Discord, aucun aléatoire (le tirage lui-même reste dans le moteur).
 */

/** Texte comparable : sans accents, sans casse, sans ponctuation. */
export function normalizeDrawText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const LEGACY_TITLES = new Set(TOWER_LEGACY_GENERIC_TITLES.map(normalizeDrawText));

/** Vrai si ce titre fait partie des anciens défis génériques flous, jamais retenus par le tirage. */
export function isLegacyGenericTitle(title: string): boolean {
  return LEGACY_TITLES.has(normalizeDrawText(title));
}

/** Nombre d'anciens défis génériques neutralisés (affiché dans la PR et la documentation). */
export const TOWER_LEGACY_GENERIC_TITLE_COUNT = TOWER_LEGACY_GENERIC_TITLES.length;

/**
 * Variantes de nom rencontrées dans la table `Game` (import Steam, ajout manuel, abréviations de la communauté).
 * L'appid Steam reste prioritaire : un jeu « Counter-Strike 2 » avec `steamAppId: 730` est reconnu même si son nom
 * ne correspond à aucune variante.
 */
const GAME_NAME_ALIASES: Readonly<Record<string, readonly string[]>> = {
  CS2: ["counter strike 2", "counter strike", "cs go", "csgo", "cs 2"],
  Valorant: ["valorant"],
  LoL: ["league of legends"],
  Fortnite: ["fortnite"],
  Apex: ["apex legends"],
  Minecraft: ["minecraft"],
  Terraria: ["terraria"],
  "Rocket League": ["rocket league"],
  "Overwatch 2": ["overwatch 2", "overwatch"],
  Deadlock: ["deadlock"],
  "Dota 2": ["dota 2", "dota"],
  "Marvel Rivals": ["marvel rivals"],
  "GTA V": ["grand theft auto v", "grand theft auto 5", "gta 5", "gta online"],
  "Elden Ring": ["elden ring"],
  "Lethal Company": ["lethal company"],
  "Among Us": ["among us"],
  Phasmophobia: ["phasmophobia"],
  "Fall Guys": ["fall guys", "fall guys ultimate knockout"],
  "Rainbow Six Siege": ["tom clancys rainbow six siege", "rainbow six siege", "rainbow 6 siege", "r6 siege", "r6s"],
  PUBG: ["pubg battlegrounds", "playerunknowns battlegrounds", "pubg"],
  Valheim: ["valheim"],
  "Stardew Valley": ["stardew valley"],
  "Dead by Daylight": ["dead by daylight", "dbd"],
  "Helldivers 2": ["helldivers 2", "helldivers ii"],
  "Sea of Thieves": ["sea of thieves"],
};

const LABEL_BY_NAME = new Map<string, string>();
for (const label of TOWER_POPULAR_GAMES_LIST) {
  LABEL_BY_NAME.set(normalizeDrawText(label), label);
  for (const alias of GAME_NAME_ALIASES[label] ?? []) LABEL_BY_NAME.set(normalizeDrawText(alias), label);
}

/** Libellé du catalogue par jeu correspondant à un nom réel, ou null. */
export function matchCatalogueLabel(name: string): string | null {
  return LABEL_BY_NAME.get(normalizeDrawText(name)) ?? null;
}

/** Libellé du catalogue par jeu correspondant à un jeu de la table `Game` (appid Steam prioritaire, puis nom). */
export function matchCatalogueLabelForGame(game: { name: string; steamAppId?: number | null }): string | null {
  if (game.steamAppId !== null && game.steamAppId !== undefined) {
    for (const [label, appId] of Object.entries(TOWER_POPULAR_GAMES_STEAM_APP_IDS)) {
      if (appId === game.steamAppId) return label;
    }
  }
  return matchCatalogueLabel(game.name);
}

/**
 * Titres des offres gratuites en cours qui correspondent à un jeu du catalogue par jeu. C'est la seule source du
 * palier « jeu gratuit » : un jeu payant n'est jamais proposé hors possession, et un jeu free-to-play non installé
 * n'est proposé que s'il apparaît dans une offre gratuite de la communauté.
 */
export function freeGameLabelsFromOfferTitles(titles: readonly string[]): string[] {
  const labels: string[] = [];
  for (const title of titles) {
    const label = matchCatalogueLabel(title);
    if (label && !labels.includes(label)) labels.push(label);
  }
  return labels;
}

export type DrawGame = { id: string; name: string; steamAppId: number | null };

export type TowerDrawCandidate =
  | {
    /** Défi du catalogue par jeu (jeu possédé, ou jeu gratuit non possédé). */
    source: "GAME";
    label: string;
    /** `Game.id` réel, ou null pour un jeu gratuit absent de la bibliothèque de la communauté. */
    gameId: string | null;
    challenge: TowerPopularGameChallenge;
  }
  | {
    /** Défi du catalogue par genre (aucun jeu imposé, exemples seulement). */
    source: "GENRE";
    genre: TowerChallengeGenre;
    genreLabel: string;
    challenge: TowerGenreChallenge;
  };

/** Clé stable d'un candidat : sert au dédoublonnage et au suivi des défis déjà joués. */
export function drawCandidateKey(candidate: TowerDrawCandidate): string {
  return candidate.source === "GAME"
    ? `game:${candidate.label}:${normalizeDrawText(candidate.challenge.title)}`
    : `genre:${candidate.genre}:${normalizeDrawText(candidate.challenge.title)}`;
}

/** Défis du catalogue par jeu pour les jeux possédés, sans les anciens défis génériques flous. */
export function ownedGameCandidates(games: readonly DrawGame[]): TowerDrawCandidate[] {
  const candidates: TowerDrawCandidate[] = [];
  for (const game of games) {
    const label = matchCatalogueLabelForGame(game);
    if (!label) continue;
    for (const challenge of TOWER_POPULAR_GAMES_CHALLENGES) {
      if (challenge.game !== label) continue;
      if (isLegacyGenericTitle(challenge.title)) continue;
      candidates.push({ source: "GAME", label, gameId: game.id, challenge });
    }
  }
  return candidates;
}

/**
 * Défis du catalogue par jeu pour les jeux gratuits non possédés (free-to-play + offres en cours).
 * `knownGameIds` associe un libellé à un `Game.id` réel quand la bibliothèque le connaît déjà.
 */
export function freeGameCandidates(
  labels: readonly string[],
  knownGameIds: Readonly<Record<string, string>> = {},
): TowerDrawCandidate[] {
  const candidates: TowerDrawCandidate[] = [];
  for (const label of [...new Set(labels)]) {
    for (const challenge of TOWER_POPULAR_GAMES_CHALLENGES) {
      if (challenge.game !== label) continue;
      if (isLegacyGenericTitle(challenge.title)) continue;
      candidates.push({ source: "GAME", label, gameId: knownGameIds[label] ?? null, challenge });
    }
  }
  return candidates;
}

/** Défis de genre pour une liste de genres (un défi peut répéter ses `exampleGames` : jamais de doublon de titre). */
export function genreCandidates(genres: readonly TowerChallengeGenre[]): TowerDrawCandidate[] {
  const wanted = new Set(genres);
  const seen = new Set<string>();
  const candidates: TowerDrawCandidate[] = [];
  for (const challenge of TOWER_CHALLENGE_GENRE_CATALOGUE) {
    if (!wanted.has(challenge.genre as TowerChallengeGenre)) continue;
    if (isLegacyGenericTitle(challenge.title)) continue;
    const key = drawCandidateKey({ source: "GENRE", genre: challenge.genre as TowerChallengeGenre, genreLabel: challenge.genreLabel, challenge });
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({ source: "GENRE", genre: challenge.genre as TowerChallengeGenre, genreLabel: challenge.genreLabel, challenge });
  }
  return candidates;
}

/** Dernier repli « Un peu de tout » : tous les genres du catalogue. */
export function allGenreCandidates(): TowerDrawCandidate[] {
  return genreCandidates(TOWER_CHALLENGE_GENRES);
}

/** Retire les candidats déjà joués (comparaison sur le titre du catalogue, avant mise en forme du titre attribué). */
export function excludePlayedCandidates<T extends TowerDrawCandidate>(candidates: readonly T[], playedTitles: readonly string[]): T[] {
  const played = new Set(playedTitles.map(normalizeDrawText));
  return candidates.filter((candidate) => !played.has(normalizeDrawText(candidate.challenge.title)));
}

/** Dédoublonne des candidats (même clé), en conservant l'ordre. */
export function dedupeDrawCandidates<T extends TowerDrawCandidate>(candidates: readonly T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const candidate of candidates) {
    const key = drawCandidateKey(candidate);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(candidate);
  }
  return result;
}

/** Titre du catalogue, indépendant de la mise en forme du titre attribué (définition TowerChallengeDefinition). */
export function candidateDefinitionTitle(candidate: TowerDrawCandidate): string {
  return candidate.challenge.title;
}

/**
 * Instructions stockées dans la définition : objectif chiffré puis preuve attendue. Les deux viennent du catalogue
 * (jamais de texte poétique ou flou).
 */
export function candidateInstructions(candidate: TowerDrawCandidate): string {
  return `${candidate.challenge.objective} Preuve attendue : ${candidate.challenge.proof}`.slice(0, 1500);
}
