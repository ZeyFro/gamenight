// Cartes Minecraft en production : essai, import, activation, désactivation (docs/IMPORT_CARTES.md).
//
// Lancé par .github/workflows/cards-production.yml, à la main et depuis main. Hors GitHub Actions, seule une base LOCALE est acceptée.
// Tout passe par des variables, jamais par des arguments : CARDS_PRODUCTION_DATABASE_URL, CARDS_ACTION (essai par défaut),
// CARDS_CONFIRM_DATABASE, CARDS_CONFIRM_ACTION. Ni l'hôte, ni le rôle, ni le mot de passe ne sont affichés.
// Codes de sortie : 0 ok, 1 erreur inattendue (transaction annulée), 2 refus (aucune écriture).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { FILE, assertExpectedFile, assertMatchesFile, formatState, readRequest, readState, setActive } from "./cards-production-lib.mjs";
import { EXIT, RefusalError, parseTarget, redact } from "./db-migrate-lib.mjs";
import { formatPlan, formatProblems, parseCards, runImport, validateCards } from "./import-cards-lib.mjs";

const say = (lines) => console.log([lines].flat().join("\n"));
const databaseUrl = process.env.CARDS_PRODUCTION_DATABASE_URL;

async function main() {
  const { action, label } = readRequest(process.env);
  say([`Action : ${action}`, `Identifiant de la base : ${label}`]);

  const cards = parseCards(readFileSync(FILE, "utf8"));
  const { problems } = validateCards(cards, { publicDir: resolve("public") });
  if (problems.length) {
    say(formatProblems(problems));
    throw new RefusalError("fichier incomplet ou invalide, aucune écriture");
  }
  assertExpectedFile(cards);

  const client = new PrismaClient({ datasourceUrl: databaseUrl, log: [] });
  try {
    if (action === "activer" || action === "desactiver") {
      const { count, state } = await setActive(client, cards, action === "activer");
      say([count ? `OK : ${count} cartes ${action === "activer" ? "activées" : "désactivées"}` : "OK : rien à changer", ...formatState(state)]);
      return;
    }
    const execute = action === "importer";
    // Le contrôle des 30 cartes se fait AVANT la validation de la transaction : un écart annule tout.
    const plan = await runImport(client, cards, { execute, verify: async (tx) => assertMatchesFile(await readState(tx), cards) });
    say([...formatPlan(plan, { execute }), ...formatState(await readState(client))]);
    if (plan.problems.length) throw new RefusalError("modification interdite, aucune écriture");
    say(execute ? "OK : import terminé. Les cartes créées sont inactives : l'activation est une action séparée." : "ESSAI : aucune écriture.");
  } finally {
    await client.$disconnect();
  }
}

/** Tout ce qui identifie la connexion ; une URL illisible est masquée en entier. */
function secrets() {
  try {
    const { host, username, password } = parseTarget(databaseUrl);
    return [databaseUrl, password, username, host];
  } catch {
    return [databaseUrl];
  }
}

main().then(
  () => process.exit(EXIT.OK),
  (error) => {
    const refused = error instanceof RefusalError;
    const message = refused ? `REFUSÉ : ${error.message}` : `ERREUR INATTENDUE : ${error?.message ?? error}\nTransaction annulée : relancer l'action « essai » pour vérifier l'état.`;
    console.error(redact(message, secrets()));
    process.exit(refused ? EXIT.REFUSED : EXIT.UNEXPECTED);
  },
);
