import { expandGameSearchQuery } from "@/lib/game-search-aliases";

export interface TeamGameOption { id: string; name: string }

function normalizedGameName(name: string): string {
  return name.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr-FR");
}

/** Hide display duplicates; never alter game records or existing teams. */
export function uniqueTeamGameOptions(games: readonly TeamGameOption[]): TeamGameOption[] {
  const seen = new Set<string>();
  return games.filter((game) => {
    const key = normalizedGameName(game.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function filterTeamGameOptions(games: readonly TeamGameOption[], query: string): TeamGameOption[] {
  // Alias connu (« CS2 » trouve « Counter-Strike 2 ») : la saisie et son nom développé.
  const terms = expandGameSearchQuery(query).map(normalizedGameName).filter((term) => term.length > 0);
  if (terms.length === 0) return [...games];
  return games.filter((game) => { const name = normalizedGameName(game.name); return terms.some((term) => name.includes(term)); });
}
