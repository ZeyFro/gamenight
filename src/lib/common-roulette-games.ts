import { rankGameSuggestions, type GameTaste, type SuggestibleGame } from "@/lib/game-preferences";

export interface CommonRouletteGame extends SuggestibleGame {
  coverUrl: string | null;
}

export interface CommonRouletteParticipant extends GameTaste {
  id: string;
  /** null signifie que la bibliothèque n’a pas pu être chargée/validée. */
  games: CommonRouletteGame[] | null;
}

/** Intersection stricte des bibliothèques du roster, puis règles capacité/préférences partagées. */
export function commonRouletteGames(participants: readonly CommonRouletteParticipant[], playerCount: number) {
  const knownLibraryCount = participants.filter((participant) => participant.games !== null).length;
  if (participants.length !== playerCount || playerCount < 1 || knownLibraryCount !== playerCount) {
    return { knownLibraryCount, games: [] as CommonRouletteGame[] };
  }

  const [first, ...rest] = participants;
  if (!first?.games?.length) return { knownLibraryCount, games: [] as CommonRouletteGame[] };
  const otherIds = rest.map((participant) => new Set(participant.games!.map((game) => game.id)));
  const common = first.games.filter((game) => otherIds.every((ids) => ids.has(game.id)));
  const tastes = participants.map(({ preferredGameCategories, refusedGameCategories }) => ({ preferredGameCategories, refusedGameCategories }));
  const ranked = rankGameSuggestions(common, tastes).suggestions;
  const byId = new Map(common.map((game) => [game.id, game]));
  return { knownLibraryCount, games: ranked.flatMap(({ id }) => byId.has(id) ? [byId.get(id)!] : []) };
}
