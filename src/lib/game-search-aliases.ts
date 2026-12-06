/** Filtre Prisma « le nom contient la recherche », alias compris (« CS2 » trouve « Counter-Strike 2 »). À utiliser pour toute recherche de jeu côté serveur. */
export function gameNameSearchWhere(query: string): { OR: Array<{ name: { contains: string; mode: "insensitive" } }> } {
  return { OR: expandGameSearchQuery(query).map((term) => ({ name: { contains: term, mode: "insensitive" as const } })) };
}

/**
 * Alias courts → termes de recherche réels (bug signalé par Maxime : « CS2 »
 * ne trouvait pas « Counter-Strike 2 », car la recherche ne matche que par
 * sous-chaîne du nom officiel, sans connaître les abréviations que les
 * joueurs utilisent). Couverture alignée sur le catalogue de jeux populaires
 * (`src/lib/tower-challenge-popular-games-catalogue.ts`).
 *
 * Correspondance EXACTE du terme court, insensible à la casse (jamais de
 * sous-chaîne : "LoL" ne doit pas matcher dans un texte plus long).
 */
const GAME_SEARCH_ALIASES: Readonly<Record<string, string>> = {
  cs2: "Counter-Strike 2",
  csgo: "Counter-Strike",
  cs: "Counter-Strike",
  lol: "League of Legends",
  r6: "Rainbow Six Siege",
  r6s: "Rainbow Six Siege",
  gta: "Grand Theft Auto",
  gta5: "Grand Theft Auto V",
  gtav: "Grand Theft Auto V",
  ow: "Overwatch",
  ow2: "Overwatch 2",
  dbd: "Dead by Daylight",
  hd2: "Helldivers 2",
  sot: "Sea of Thieves",
  val: "Valorant",
  rl: "Rocket League",
};

/**
 * Renvoie la requête d'origine, suivie de la ou des variantes à essayer en
 * plus quand la requête (après `trim`) correspond EXACTEMENT, insensible à
 * la casse, à un alias connu. Jamais de doublon ; la requête brute reste
 * toujours en tête pour ne pas changer le comportement des requêtes sans
 * alias.
 */
export function expandGameSearchQuery(query: string): string[] {
  const trimmed = query.trim();
  const variants = [trimmed];
  const expanded = GAME_SEARCH_ALIASES[trimmed.toLowerCase()];
  if (expanded && !variants.some((v) => v.toLowerCase() === expanded.toLowerCase())) {
    variants.push(expanded);
  }
  return variants;
}
