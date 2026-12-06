import { TOWER_CHALLENGE_GENRE_CATALOGUE, type TowerGenreChallenge } from "@/lib/tower-challenge-genre-catalogue";

/**
 * Tirage par genre (retour Maxime, 04/12/2026) : un défi par genre reste générique dans son attribution
 * (n'importe quel jeu du genre convient), mais ne doit être proposé qu'à un membre qui a un lien réel avec ce
 * genre — jamais à tout le monde par défaut, sinon on reproduit exactement le défi flou qu'on retire.
 *
 * Limite documentée (voir description de PR) : le modèle `Game` n'a aucun champ de genre fiable (ni `genre`, ni
 * `tags`, ni classification IGDB exploitée) ; on reste donc pragmatique et on compare les NOMS des jeux possédés
 * (ou gratuits) du membre aux `exampleGames` de chaque défi de genre, insensible à la casse et aux accents. Un
 * membre est éligible à un genre dès qu'il possède (ou a accès gratuitement à) au moins un jeu dont le nom
 * correspond à un des `exampleGames` d'un défi de ce genre.
 */

function normalizeGameName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export type OwnedGame = { name: string; free?: boolean };

/** Vrai si au moins un des jeux possédés ou gratuits correspond à un des jeux d'exemple du genre. */
export function isGenreChallengeEligible(ownedGames: readonly OwnedGame[], exampleGames: readonly string[]): boolean {
  const owned = new Set(ownedGames.map(game => normalizeGameName(game.name)));
  const free = new Set(ownedGames.filter(game => game.free === true).map(game => normalizeGameName(game.name)));
  return exampleGames.some(example => {
    const normalized = normalizeGameName(example);
    return owned.has(normalized) || free.has(normalized);
  });
}

/**
 * Filtre le catalogue de genre sur ce que le membre possède réellement (ou un jeu gratuit) : jamais un défi de
 * genre pour un genre auquel le membre n'a aucun accès. Pure et testable, sans accès base.
 */
export function selectEligibleGenreChallenges(
  ownedGames: readonly OwnedGame[],
  catalogue: readonly TowerGenreChallenge[] = TOWER_CHALLENGE_GENRE_CATALOGUE,
): readonly TowerGenreChallenge[] {
  const eligibleGenres = new Set(
    Array.from(new Set(catalogue.map(challenge => challenge.genre))).filter(genre => {
      const exampleGames = catalogue.find(challenge => challenge.genre === genre)?.exampleGames ?? [];
      // Un genre peut apparaître dans plusieurs défis avec les mêmes exampleGames ; on vérifie sur l'union réelle.
      const allExamples = catalogue.filter(challenge => challenge.genre === genre).flatMap(challenge => challenge.exampleGames);
      return isGenreChallengeEligible(ownedGames, allExamples.length ? allExamples : exampleGames);
    }),
  );
  return catalogue.filter(challenge => eligibleGenres.has(challenge.genre));
}
