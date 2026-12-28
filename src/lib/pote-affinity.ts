import { matchLibraries, uniqueLibraryGames } from "@/lib/game-search";
import { prisma } from "@/lib/prisma";

/**
 * R09 — Affinité entre potes (première étape) : pourcentage de jeux en commun
 * et liste des jeux en commun, calculés à partir des bibliothèques existantes
 * (`UserGame.owned = true`). Derrière `POTE_AFFINITY_ENABLED`, OFF par défaut
 * (seule la valeur exacte `true` l'allume). Aucune migration, aucune carte
 * d'amitié ni cosmétique duo dans cette étape.
 */
export function isPoteAffinityEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.POTE_AFFINITY_ENABLED === "true";
}

export type AffinityGame = { id: string; name: string; igdbId?: number | null; steamAppId?: number | null };

export type PoteAffinity = {
  /** Pourcentage arrondi de jeux en commun dans l'union des deux bibliothèques (0 à 100). */
  percent: number;
  commonGames: { id: string; name: string }[];
  commonCount: number;
  totalCount: number;
  /** Taille de chaque bibliothèque, comptée comme sur `/bibliotheque`. */
  viewerCount: number;
  poteCount: number;
};

/**
 * Affinité symétrique et transparente : jeux possédés en commun divisé par le
 * nombre de jeux possédés par l'un ou l'autre (union), arrondi à l'entier.
 * Chaque bibliothèque est dédoublonnée comme à l'écran (`uniqueLibraryGames`),
 * sinon un jeu présent en fiche Steam et en fiche IGDB comptait deux fois.
 * Deux bibliothèques vides donnent 0 %. La liste des jeux en commun est triée
 * par nom (ordre français).
 */
export function computePoteAffinity(
  viewerGames: readonly AffinityGame[],
  poteGames: readonly AffinityGame[]
): PoteAffinity {
  const mine = uniqueLibraryGames([...new Map(viewerGames.map((game) => [game.id, game])).values()]);
  const theirs = uniqueLibraryGames([...new Map(poteGames.map((game) => [game.id, game])).values()]);
  const commonGames = matchLibraries(mine, theirs)
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const totalCount = mine.length + theirs.length - commonGames.length;
  const percent = totalCount === 0 ? 0 : Math.round((commonGames.length * 100) / totalCount);
  return { percent, commonGames, commonCount: commonGames.length, totalCount, viewerCount: mine.length, poteCount: theirs.length };
}

/**
 * Charge les deux bibliothèques (jeux possédés uniquement). L'appelant DOIT
 * avoir vérifié l'accès à la fiche (`canViewPote` / `getPoteAccess`) avant.
 */
export async function loadPoteAffinity(viewerId: string, poteId: string): Promise<PoteAffinity> {
  const select = { gameId: true, game: { select: { name: true, igdbId: true, steamAppId: true } } } as const;
  // Même ordre que `/bibliotheque` : le dédoublonnage garde la même fiche.
  const orderBy = { game: { name: "asc" } } as const;
  const [viewerRows, poteRows] = await Promise.all([
    prisma.userGame.findMany({ where: { userId: viewerId, owned: true }, select, orderBy }),
    prisma.userGame.findMany({ where: { userId: poteId, owned: true }, select, orderBy }),
  ]);
  const toGames = (rows: typeof viewerRows): AffinityGame[] =>
    rows.map(({ gameId, game }) => ({ id: gameId, ...game }));
  return computePoteAffinity(toGames(viewerRows), toGames(poteRows));
}
