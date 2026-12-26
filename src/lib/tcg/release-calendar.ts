/**
 * Calendrier des sorties de cartes, écrit À LA MAIN : ajouter, dater ou retirer une ligne ici suffit. Liste de départ : les jeux du cahier
 * (T01). `date` (AAAA-MM-JJ, jour de Paris) seulement quand Maxime l'a fixée ; sans elle, « Bientôt ». Ne JAMAIS inventer une date.
 * Un jeu quitte la page tout seul dès qu'il a des cartes au catalogue.
 */
export interface CardRelease {
  title: string;
  /** Nouveau jeu, ou nouvelles cartes d'un jeu déjà ouvert (qui, elles, restent affichées jusqu'à ce qu'on retire la ligne). */
  kind: "game" | "cards";
  date?: string;
}

const game = (title: string): CardRelease => ({ title, kind: "game" });

export const CARD_RELEASES: readonly CardRelease[] = [
  "Minecraft", "GTA 5", "CS2", "Valorant", "League of Legends", "Fortnite", "Apex", "Call of Duty", "Forza", "Overwatch", "Rainbow Six", "Elden Ring", "Valheim",
  "Rust", "Sea of Thieves", "Lethal Company", "Phasmophobia", "Among Us", "Fall Guys", "Dead by Daylight", "Les Sims", "Stardew Valley", "Satisfactory", "Deadlock", "Portal", "Garry's Mod",
].map(game);

export interface UpcomingRelease {
  title: string;
  kind: CardRelease["kind"];
  /** `null` = « Bientôt ». */
  date: string | null;
}

/** Sorties datées d'abord, par date, puis les « Bientôt » dans l'ordre du fichier. Une date dépassée sans cartes redevient « Bientôt ». */
export function upcomingReleases(releases: readonly CardRelease[], openGames: readonly string[], today: string): UpcomingRelease[] {
  const normalize = (name: string) => name.trim().toLocaleLowerCase("fr");
  const open = new Set(openGames.map(normalize));
  return releases
    .filter((release) => release.kind === "cards" || !open.has(normalize(release.title)))
    .map(({ title, kind, date }) => ({ title, kind, date: date && date >= today ? date : null }))
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
}
