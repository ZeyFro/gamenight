// Tower : format du titre d'un défi attribué (PR 1/3, retour de Maxime « super nuls »). Fonctions pures, sans Steam ni base.

/** Limite affichée : le préfixe jeu compte dans cette limite, jamais le nom du jeu lui-même qui n'est jamais tronqué. */
export const TOWER_CHALLENGE_TITLE_MAX = 60;

const SEPARATOR = " — ";

/**
 * Compose le titre d'un défi solo/équipe lié à un jeu : "🎮 Lance : <jeu>" en premier, puis le nom du défi si la
 * place le permet. Le nom du jeu n'est jamais tronqué ; c'est le nom du défi qui l'est, avec "…", pour tenir dans
 * `TOWER_CHALLENGE_TITLE_MAX` caractères au total. Si même le préfixe seul dépasse la limite, il est renvoyé entier
 * (jamais de nom de jeu coupé).
 */
export function buildTowerChallengeTitle(gameName: string, challengeTitle: string): string {
  return buildWithPrefix("🎮 Lance : " + gameName.trim(), challengeTitle);
}

/**
 * Titre d'un défi de genre (catalogue #846) : « 🕹️ Genre : <genre> » puis le nom du défi. Aucun jeu n'est imposé,
 * le genre est le repère affiché au joueur.
 */
export function buildTowerGenreChallengeTitle(genreLabel: string, challengeTitle: string): string {
  return buildWithPrefix("🕹️ Genre : " + genreLabel.trim(), challengeTitle);
}

/** Titre du dernier repli « Un peu de tout » (n'importe quel genre, aucun jeu imposé). */
export function buildTowerUnPeuDeToutTitle(challengeTitle: string): string {
  return buildWithPrefix("🎲 Un peu de tout", challengeTitle);
}

function buildWithPrefix(prefix: string, challengeTitle: string): string {
  if (prefix.length >= TOWER_CHALLENGE_TITLE_MAX) return prefix;
  const remaining = TOWER_CHALLENGE_TITLE_MAX - prefix.length - SEPARATOR.length;
  const title = challengeTitle.trim();
  if (remaining <= 0 || !title) return prefix;
  if (title.length <= remaining) return prefix + SEPARATOR + title;
  if (remaining <= 1) return prefix;
  return prefix + SEPARATOR + title.slice(0, remaining - 1).trimEnd() + "…";
}
