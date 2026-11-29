// Usage : node --experimental-strip-types scripts/etat-compteur.ts [--check]
// Sans option : réécrit la ligne « Compteurs » de docs/ETAT.md. Avec --check : échoue (code 1) si elle est fausse.
import { readFileSync, writeFileSync } from "node:fs";
// @ts-expect-error — l'extension .ts est requise par `node --experimental-strip-types` (non autorisée par tsc)
import { countEtat, parseDisplayedCounters, parseEtatRows, withComputedCounters } from "../src/lib/etat-compteur.ts";

const path = new URL("../docs/ETAT.md", import.meta.url);
const markdown = readFileSync(path, "utf8");
const counts = countEtat(parseEtatRows(markdown));
const shown = parseDisplayedCounters(markdown);
if (process.argv.includes("--check")) {
  if (!shown || shown.green !== counts.green || shown.total !== counts.total) {
    console.error(`Compteur faux : affiché ${shown ? `${shown.green}/${shown.total}` : "absent"}, calculé ${counts.green}/${counts.total}. Lancer : npm run etat:compteur`);
    process.exit(1);
  }
  console.log(`Compteur juste : ✅ ${counts.green} / ${counts.total}`);
} else {
  writeFileSync(path, withComputedCounters(markdown));
  console.log(`docs/ETAT.md mis à jour : ✅ ${counts.green} / ${counts.total} (hors 🚫 ${counts.removed})`);
}
