// Import des cartes du TCG depuis un fichier JSON (docs/IMPORT_CARTES.md). Base LOCALE uniquement.
//
//   node scripts/import-cards.mjs [--file=data/cartes/minecraft.json]                      (dry-run, par défaut)
//   node scripts/import-cards.mjs [--file=<…>] --execute --confirm-database=<nom exact>
//
// À lancer depuis la racine du dépôt (les images sont lues dans ./public). Variable : CARDS_DATABASE_URL (jamais
// DATABASE_URL). Codes de sortie : 0 ok ou dry-run, 1 erreur inattendue (transaction annulée), 2 refus (aucune écriture).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { EXIT, RefusalError, parseTarget, redact } from "./db-migrate-lib.mjs";
import { assertImportTarget, formatPlan, formatProblems, parseCards, plural, readArgs, runImport, validateCards } from "./import-cards-lib.mjs";

const say = (lines) => console.log([lines].flat().join("\n"));
const databaseUrl = process.env.CARDS_DATABASE_URL;

function readFile(file) {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    throw new RefusalError(`Fichier illisible : ${file} (${error?.code ?? "erreur"})`);
  }
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  // La cible est contrôlée en premier ; sans elle, le fichier est quand même vérifié (utile pendant le remplissage).
  const target = databaseUrl ? assertImportTarget(databaseUrl, args) : null;
  if (target) say(`Cible : ${target.host}:${target.port}/${target.database}`);

  const cards = parseCards(readFile(args.file));
  say(`Fichier : ${args.file} (${cards.length} ${plural(cards.length, "carte")})`);
  const { problems, warnings } = validateCards(cards, { publicDir: resolve("public") });
  for (const warning of warnings) say(`AVERTISSEMENT : ${warning}`);
  if (problems.length) {
    say(formatProblems(problems));
    throw new RefusalError("fichier incomplet ou invalide, aucune écriture");
  }
  if (!target) throw new RefusalError("fichier valide, mais CARDS_DATABASE_URL est absente : aucune comparaison avec la base, aucune écriture");

  const client = new PrismaClient({ datasourceUrl: databaseUrl, log: [] });
  try {
    const plan = await runImport(client, cards, args);
    say(formatPlan(plan, args));
    if (plan.problems.length) throw new RefusalError("modification interdite, aucune écriture");
    if (!args.execute) {
      say("DRY-RUN : aucune écriture. Relancer avec --execute --confirm-database=<nom exact de la base> pour écrire.");
    } else {
      const written = plan.create.length + plan.update.length;
      say(written ? `OK : ${written} ${plural(written, "carte écrite", "cartes écrites")}. L'état actif ou inactif n'est jamais modifié.` : "OK : rien à écrire, la base est déjà à jour.");
    }
  } finally {
    await client.$disconnect();
  }
}

/** Mot de passe à masquer dans une erreur inattendue ; une URL illisible est masquée en entier. */
function secrets() {
  try {
    return [databaseUrl, databaseUrl && parseTarget(databaseUrl).password];
  } catch {
    return [databaseUrl];
  }
}

main().then(
  () => process.exit(EXIT.OK),
  (error) => {
    if (error instanceof RefusalError) {
      console.error(`REFUSÉ : ${error.message}`);
      process.exit(EXIT.REFUSED);
    }
    console.error(redact(`ERREUR INATTENDUE : ${error?.message ?? error}\nLes écritures sont dans une seule transaction, annulée en cas d'erreur : relancer sans --execute pour vérifier l'état.`, secrets()));
    process.exit(EXIT.UNEXPECTED);
  },
);
