import type { TowerChallengeGenre } from "@/lib/tower-challenge-genre-catalogue";

/**
 * Rôles Discord de genre (décision Maxime, 05/12/2026) : le lien joueur → genre qui manquait au catalogue #846.
 * Le catalogue par genre ne pouvait jusqu'ici relier un membre à un genre que par le NOM d'un jeu possédé (le modèle
 * `Game` n'a ni `genre` ni `tags` exploitables) ; un membre qui possède un jeu hors des `exampleGames` d'un genre
 * n'était donc jamais éligible. Ces rôles donnent un second lien, explicite et choisi par le joueur.
 *
 * Les identifiants sont publics (rôles du serveur Discord GameNight) et volontairement en dur : ils ne changent pas
 * d'un environnement à l'autre, contrairement aux cuid Prisma. Un identifiant absent de cette table est simplement
 * ignoré (jamais d'erreur : un serveur sans ces rôles reste fonctionnel).
 */
export const TOWER_GENRE_ROLE_IDS: Readonly<Record<string, readonly TowerChallengeGenre[]>> = {
  // Jeux compétitifs
  "1578694783411552318": ["fps_competitif"],
  // Survie
  "1578694951787569273": ["survie"],
  // Battle royale
  "1578695055093399635": ["battle_royale"],
  // RPG/MMO
  "1578695130330824714": ["mmo_rpg"],
  // Coop
  "1578695170285772842": ["coop_party"],
  // Course/sport
  "1578695211222179931": ["course", "sport"],
  // Stratégie/cartes
  "1578695283708002415": ["strategie", "jeu_de_cartes_tactique"],
  // Horreur
  "1578695324170715277": ["horreur_coop"],
};

/**
 * Rôle « Un peu de tout » : dernier repli. Un membre qui le porte accepte n'importe quel genre, donc n'importe quel
 * défi du catalogue par genre — jamais un jeu payant qu'il ne possède pas (les défis de genre ne nomment aucun jeu
 * comme condition, seulement des exemples).
 */
export const TOWER_ALL_GENRES_ROLE_ID = "1578695364167475320";

export type TowerGenreRoleLink = {
  /** Genres explicitement liés par un rôle de genre. */
  genres: TowerChallengeGenre[];
  /** Vrai si le membre porte le rôle « Un peu de tout » (ou un rôle de genre inconnu de la table). */
  allGenres: boolean;
};

/**
 * Traduit les identifiants de rôles Discord d'un membre en genres. Fonction pure : aucun appel Discord, aucune base.
 * Les doublons sont retirés, l'ordre du catalogue est conservé.
 */
export function genresFromRoleIds(roleIds: readonly string[]): TowerGenreRoleLink {
  const genres: TowerChallengeGenre[] = [];
  let allGenres = false;
  for (const roleId of roleIds) {
    if (roleId === TOWER_ALL_GENRES_ROLE_ID) {
      allGenres = true;
      continue;
    }
    for (const genre of TOWER_GENRE_ROLE_IDS[roleId] ?? []) {
      if (!genres.includes(genre)) genres.push(genre);
    }
  }
  return { genres, allGenres };
}

/** Vrai si ce rôle est un rôle de genre connu (utile aux tests et à la documentation). */
export function isTowerGenreRole(roleId: string): boolean {
  return roleId === TOWER_ALL_GENRES_ROLE_ID || roleId in TOWER_GENRE_ROLE_IDS;
}
