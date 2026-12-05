// Fonctions pures (aucun accès Prisma) pour la cascade de repli du tirage Tower solo (bug Melah/CS2,
// 05/12/2026) : construction de la liste "jeux accessibles" pour l'éligibilité de genre (#846) et
// lecture du libellé de genre stocké dans `TowerChallengeDefinition.category` ("GENRE:<genre>").
import { TOWER_CHALLENGE_GENRE_CATALOGUE } from "@/lib/tower-challenge-genre-catalogue";
import { TOWER_FREE_TO_PLAY_POPULAR_GAMES, TOWER_FREE_TO_PLAY_REAL_NAMES } from "@/lib/tower-free-to-play-games";
import type { OwnedGame } from "@/lib/tower-genre-challenge-selection";

/** Préfixe de catégorie réservé aux défis de genre importés (#846), jamais utilisé par la variété existante. */
export function genreCategory(genre: string): string {
  return `GENRE:${genre}`.slice(0, 30);
}

/** Libellé lisible ("FPS compétitif", …) à partir de la catégorie `GENRE:<genre>` stockée en base, pour l'affichage du titre. */
export function genreLabelFromCategory(category: string | null): string | null {
  if (!category?.startsWith("GENRE:")) return null;
  const genre = category.slice("GENRE:".length);
  return TOWER_CHALLENGE_GENRE_CATALOGUE.find(challenge => challenge.genre === genre)?.genreLabel ?? null;
}

/**
 * Jeux possédés (noms réels) + jeux gratuits du catalogue #845 (toujours "accessibles", qu'ils soient
 * possédés ou non) : liste à passer à `isGenreChallengeEligible` pour le niveau 3 de la cascade.
 */
export function buildOwnedGamesForGenreMatch(ownedGameNames: readonly string[]): readonly OwnedGame[] {
  const owned = ownedGameNames.map(name => ({ name, free: false }));
  const free = TOWER_FREE_TO_PLAY_POPULAR_GAMES.map(label => ({ name: TOWER_FREE_TO_PLAY_REAL_NAMES[label] ?? label, free: true }));
  return [...owned, ...free];
}
