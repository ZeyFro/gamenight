// Rejoue les parcours : node recette/parcours/lancer.mjs [filtre] [--largeur=320,390,768,1440] [--theme=sombre,clair] [--lent] [--continuer] [--liste]
// Le filtre est une expression sur le nom du scénario. Sortie 1 au premier échec (ou à la fin avec --continuer).
import { readdirSync } from "node:fs";
import { allume, Arret, Atelier, BASE, db, ecarts, egal, lancerNavigateur, redemarrer, semer } from "./commun.mjs";

const args = process.argv.slice(2);
const option = (nom, defaut) => args.find((a) => a.startsWith(`--${nom}=`))?.split("=")[1] ?? defaut;
const connues = /^--(largeur=\d+(,\d+)*|theme=(sombre|clair)(,(sombre|clair))?|lent|continuer|liste)$/;
const inconnue = args.find((a) => a.startsWith("--") && !connues.test(a));
if (inconnue) { console.error(`Option inconnue : ${inconnue}`); process.exit(2); }
const filtre = new RegExp(args.find((a) => !a.startsWith("--")) ?? ".", "i");
const largeurs = option("largeur", "1440").split(",").map(Number);
const themes = option("theme", "sombre").split(",");

const scenarios = [];
for (const fichier of readdirSync(new URL("./scenarios/", import.meta.url)).filter((f) => f.endsWith(".mjs")).sort()) scenarios.push(...(await import(`./scenarios/${fichier}`)).default);
const choisis = scenarios.filter(({ nom }) => filtre.test(nom));
if (args.includes("--liste")) { for (const { nom } of choisis) console.log(nom); await db.$disconnect(); process.exit(0); }
if (!choisis.length) { console.error("Aucun scénario ne correspond au filtre."); await db.$disconnect(); process.exit(2); }

await fetch(`${BASE}/`).catch(() => { console.error(`Appli injoignable : ${BASE}`); process.exit(2); });
const navigateur = await lancerNavigateur();
let ok = 0, sans = 0;
const ko = [];
try {
  for (const largeur of largeurs) for (const theme of themes) {
    console.log(`── ${largeur} px, ${theme}${args.includes("--lent") ? ", connexion lente et processeur ralenti" : ""} ──`);
    redemarrer();
    for (const { nom, jouer, besoin = [], besoins = {}, ...scenario } of choisis) {
      const eteints = besoin.filter((b) => !allume(b));
      if (eteints.length || scenario.si?.() === false) { sans++; console.log(`··  ${nom} : sans objet (${eteints.length ? `${eteints.join(", ")} éteint` : "tout est allumé"})`); continue; }
      semer();
      const atelier = new Atelier(navigateur, { largeur, theme, lent: args.includes("--lent"), continuer: args.includes("--continuer") });
      Object.assign(atelier, { scenario: nom, besoins });
      const inconnues = Object.keys(besoins).filter((e) => !String(jouer).includes(`"${e}"`));
      if (inconnues.length) throw new Error(`besoins de « ${nom} » : étapes inconnues ${inconnues.join(", ")}`);
      try { await jouer(atelier); await atelier.etape("les comptes tombent juste en base", async () => egal(await ecarts(), [], "invariants")); } finally { await atelier.fermer(); ok += atelier.bilan.ok; sans += atelier.bilan.sans; ko.push(...atelier.bilan.ko.map((t) => `${largeur} ${theme} : ${t}`)); }
    }
  }
} catch (erreur) {
  if (!(erreur instanceof Arret)) { console.error("Panne du lanceur :", erreur); process.exitCode = 2; }
} finally { await navigateur.close(); await db.$disconnect(); }
console.log(`Bilan : ${ok} étape(s) OK, ${ko.length} KO, ${sans} sans objet.${ko.length ? `\n${ko.map((t) => `  - ${t}`).join("\n")}` : ""}`);
if (ko.length) process.exitCode = 1;
