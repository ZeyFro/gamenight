// Jeux de cartes acceptés par la préparation (scripts/preparer-cartes.mjs) et par le workflow « Cartes Production ».
// Liste : les jeux du cahier (T01), plus « Sommet » (T02, les cartes de la team). Un nouveau jeu = une ligne ici ET une option
// dans .github/workflows/cards-production.yml (un test compare les deux). Le titre est affiché dans l'album : ne pas le changer
// après un import.

/** « Garry's Mod » → « garrys-mod » : nom de dossier, `set` des cartes et dossier d'images. */
export function slugify(name) {
  return name.normalize("NFD").replace(/\p{M}|['’]/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const TITLES = [
  "Minecraft", "GTA 5", "CS2", "Valorant", "League of Legends", "Fortnite", "Apex", "Call of Duty", "Forza", "Overwatch", "Rainbow Six", "Elden Ring", "Valheim",
  "Rust", "Sea of Thieves", "Lethal Company", "Phasmophobia", "Among Us", "Fall Guys", "Dead by Daylight", "Les Sims", "Stardew Valley", "Satisfactory", "Deadlock",
  "Portal", "Garry's Mod", "Sommet",
];

/** `prefix` : début du code des cartes (`mc-001`). « mc » est figé par le fichier Minecraft d'origine. */
export const GAMES = TITLES.map((title) => {
  const slug = slugify(title);
  return { slug, title, prefix: slug === "minecraft" ? "mc" : slug.replaceAll("-", "") };
});

/** Jeu désigné par son titre ou son nom de dossier ; `null` s'il n'est pas dans la liste. */
export function findGame(name) {
  const slug = slugify(name ?? "");
  return GAMES.find((game) => game.slug === slug) ?? null;
}
