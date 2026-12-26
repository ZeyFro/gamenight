import { normalizeRoleKey } from "@/lib/discord-guild-roles";
import { prisma } from "@/lib/prisma";

/**
 * `/role creer` ne crée un rôle que pour un jeu du catalogue GameNight
 * (décision de Maxime du 28/11/2026 : le nom d'un jeu du catalogue, un rôle
 * par jeu). Le catalogue est la table `Game` de la bibliothèque commune :
 * aucune table ni migration nouvelle n'est nécessaire.
 *
 * La comparaison ignore la casse, les accents, la ponctuation et les espaces
 * multiples (`hades  ii` trouve « Hades II »), et le nom retenu est celui du
 * catalogue : le rôle porte donc toujours l'orthographe du jeu, et un titre
 * libre (« skibidi », un pseudo, un jeu absent du catalogue) est refusé.
 */
export function catalogNameKey(name: string): string {
  return normalizeRoleKey(name);
}

/**
 * Nom du catalogue correspondant à la saisie, ou `null` si aucun jeu ne
 * porte ce titre. Lecture seule ; les doublons STEAM/IGDB d'un même titre
 * donnent le nom le plus court, pour un rôle unique et stable.
 */
export async function findCatalogGameName(query: string): Promise<string | null> {
  const key = catalogNameKey(query);
  if (!key) return null;
  const games = await prisma.game.findMany({ select: { name: true }, orderBy: { name: "asc" } });
  let found: string | null = null;
  for (const game of games) {
    if (catalogNameKey(game.name) !== key) continue;
    if (found === null || game.name.length < found.length) found = game.name;
  }
  return found;
}

/** Clés de tous les titres du catalogue : un rôle qui porte l'une d'elles est un rôle de jeu. */
export async function listCatalogGameKeys(): Promise<Set<string>> {
  const games = await prisma.game.findMany({ select: { name: true } });
  return new Set(games.map((game) => catalogNameKey(game.name)).filter(Boolean));
}
