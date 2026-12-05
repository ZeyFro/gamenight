// Résolution jeu catalogue (#845) <-> jeu réel (table `Game`) pour le tirage Tower.
//
// Bug Melah/CS2 (05/12/2026) : `TOWER_POPULAR_GAMES_CHALLENGES` identifie un jeu par un libellé
// (`game: "CS2"`), alors que le tirage réel (`claimSoloTowerChallenge`) sélectionne des
// `TowerChallengeDefinition` par `gameId` (table `Game`). Comme ce catalogue n'était importé nulle
// part, aucune définition n'avait jamais ce `gameId` : Melah, qui possède "Counter-Strike 2" (nom
// réel en base, différent du libellé "CS2" du catalogue), tombait sur zéro défi. Cette résolution
// accepte la correspondance par `steamAppId` (730 pour CS2, prioritaire car stable) OU par nom
// normalisé avec quelques alias simples (insensible à la casse et aux accents) : les deux chemins
// doivent mener au même jeu pour CS2 (Game.steamAppId = 730, Game.name = "Counter-Strike 2").
import type { Prisma } from "@prisma/client";
import { TOWER_POPULAR_GAMES_LIST, TOWER_POPULAR_GAMES_STEAM_APP_IDS } from "@/lib/tower-challenge-popular-games-catalogue";

function normalizeGameLabel(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Alias simples (nom en base possiblement différent du libellé court du catalogue) ; le libellé lui-même est toujours inclus. */
const CATALOGUE_GAME_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "CS2": ["cs2", "counter strike 2", "counter-strike 2", "counter strike"],
  "Apex": ["apex", "apex legends"],
  "LoL": ["lol", "league of legends"],
  "Fortnite": ["fortnite"],
  "Dota 2": ["dota 2", "dota"],
  "GTA V": ["gta v", "gta 5", "grand theft auto v"],
  "PUBG": ["pubg", "pubg battlegrounds", "playerunknown s battlegrounds"],
};

/** Libellés normalisés acceptés pour chaque jeu du catalogue #845 (toujours au moins le libellé lui-même). */
function catalogueGameAliases(label: string): readonly string[] {
  const extra = CATALOGUE_GAME_ALIASES[label] ?? [];
  return Array.from(new Set([normalizeGameLabel(label), ...extra.map(normalizeGameLabel)]));
}

/**
 * Pour un jeu réel (`Game`), renvoie le libellé du catalogue #845 qui lui correspond, ou `undefined`.
 * Priorité : `steamAppId` connu (stable), puis nom normalisé avec alias.
 */
export function matchPopularGamesCatalogueLabel(game: { name: string; steamAppId: number | null }): string | undefined {
  if (game.steamAppId !== null) {
    const byAppId = Object.entries(TOWER_POPULAR_GAMES_STEAM_APP_IDS).find(([, appId]) => appId === game.steamAppId);
    if (byAppId) return byAppId[0];
  }
  const normalizedName = normalizeGameLabel(game.name);
  return TOWER_POPULAR_GAMES_LIST.find(label => catalogueGameAliases(label).includes(normalizedName));
}

/** Jeux réels de la table `Game` qui correspondent à ce libellé du catalogue #845 (par appid OU nom, dédoublonné). */
export async function resolveCatalogueGames(transaction: Prisma.TransactionClient, label: string): Promise<readonly { id: string }[]> {
  const appId = TOWER_POPULAR_GAMES_STEAM_APP_IDS[label];
  const aliases = catalogueGameAliases(label);
  const games = await transaction.game.findMany({
    where: {
      OR: [
        ...(appId ? [{ steamAppId: appId }] : []),
        { name: { in: [...aliases], mode: "insensitive" as const } },
      ],
    },
    select: { id: true },
  });
  // Dédoublonnage défensif (un même jeu pourrait matcher par appid ET par nom).
  return Array.from(new Map(games.map(game => [game.id, game])).values());
}
