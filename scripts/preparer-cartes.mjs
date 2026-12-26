// Prépare les cartes d'un jeu (docs/AJOUTER_DES_CARTES.md). N'écrit que des fichiers, jamais de base.
//
//   node scripts/preparer-cartes.mjs <dossier> [--jeu="GTA 5"]     (sans --jeu : le nom du dossier)
//
// Codes de sortie : 0 ok, 1 erreur inattendue, 2 refus (rien n'est écrit).
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { EXIT, RefusalError } from "./db-migrate-lib.mjs";
import { plural } from "./import-cards-lib.mjs";
import { prepare } from "./preparer-cartes-lib.mjs";

const args = process.argv.slice(2);
const option = args.find((arg) => arg.startsWith("--jeu="));
const folders = args.filter((arg) => arg !== option);

try {
  if (folders.length !== 1 || folders[0].startsWith("--")) throw new RefusalError('usage : node scripts/preparer-cartes.mjs <dossier> [--jeu="GTA 5"]');
  const folder = resolve(folders[0]);
  const { game, cards, warnings, board, dataFile } = await prepare({
    folder, gameName: option ? option.slice("--jeu=".length) : basename(folder), root: fileURLToPath(new URL("..", import.meta.url)),
  });
  for (const warning of warnings) console.log(`AVERTISSEMENT : ${warning}`);
  console.log([
    `OK : ${cards.length} ${plural(cards.length, "carte")} « ${game.title} » ${plural(cards.length, "préparée")}.`,
    `Fichiers : ${dataFile} et public/cartes/${game.slug}/`,
    `Planche à valider (double-clic pour l'ouvrir) : ${board}`,
  ].join("\n"));
  process.exit(EXIT.OK);
} catch (error) {
  console.error(error instanceof RefusalError ? `REFUSÉ : ${error.message}` : `ERREUR INATTENDUE : ${error?.message ?? error}`);
  process.exit(error instanceof RefusalError ? EXIT.REFUSED : EXIT.UNEXPECTED);
}
