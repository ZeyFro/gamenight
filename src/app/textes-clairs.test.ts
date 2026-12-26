// Lot 6 : on tutoie, un message d'erreur dit quoi faire, et aucun nom technique à l'écran.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(file);
    return /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) ? [file] : [];
  });
}

const INTERDITS = [
  /Une erreur est survenue[^.]*\./,
  /Choisissez des personnes|votre choix|votre décision|À vous de jouer !|À vous d’écrire|à votre rythme|Vos goûts|Choisissez un jeu pour créer/,
  /BLOB_READ_WRITE_TOKEN n'est pas|recherche IGDB|IGDB est injoignable|fiches IGDB/,
];
/** Seuls les écrans du site : les textes adressés à un groupe (Discord, défis de famille) disent « vous » à raison. */
const DOSSIERS = ["src/app", "src/components"];

describe("textes affichés", () => {
  it.each(INTERDITS)("aucun %s", (motif) => {
    const fautifs = DOSSIERS.flatMap(sources).filter((file) => motif.test(readFileSync(file, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "")));
    expect(fautifs).toEqual([]);
  });
});
