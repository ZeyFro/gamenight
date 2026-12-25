// Essai de charge LOCAL : temps de réponse et mémoire de l'application (docs/SERVEUR_MAISON_OUTILS.md).
//   node deploy/essai-charge.mjs [--url=http://127.0.0.1:3000] [--chemins=/,/sessions] [--paralleles=10]
//                                [--duree=30] [--conteneur=gamenight-app-1 | --pid=1234]
// GN_COOKIE="authjs.session-token=…" pour mesurer des pages de membre. Aucune dépendance.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const options = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const texte = a.replace(/^--/, "");
    const egal = texte.indexOf("="); // le premier seulement : un chemin peut contenir « ?tab=history »
    return [texte.slice(0, egal), texte.slice(egal + 1)];
  }),
);
const url = new URL(options.url ?? "http://127.0.0.1:3000");
if (!["127.0.0.1", "localhost"].includes(url.hostname)) {
  console.error("REFUS : essai de charge sur une adresse locale seulement.");
  process.exit(2);
}
const chemins = (options.chemins ?? "/").split(",");
// « //autre-hôte/x » ou « /\\autre-hôte » changent d'hôte : le cookie ne doit partir que vers l'adresse vérifiée.
if (chemins.some((c) => !c.startsWith("/") || new URL(c, url).origin !== url.origin)) {
  console.error("REFUS : chaque chemin commence par une seule « / » et reste sur l'adresse de --url.");
  process.exit(2);
}
const paralleles = Number(options.paralleles ?? 10);
const duree = Number(options.duree ?? 30) * 1000;
const entetes = process.env.GN_COOKIE ? { cookie: process.env.GN_COOKIE } : {};

// Mémoire en Mio : d'un conteneur (docker stats) ou d'un processus (/proc).
function memoire() {
  if (options.conteneur) {
    const texte = execFileSync("docker", ["stats", "--no-stream", "--format", "{{.MemUsage}}", options.conteneur], { encoding: "utf8" });
    const [, n, unite] = texte.match(/^([\d.]+)([KMG])iB/);
    return Number(n) * { K: 1 / 1024, M: 1, G: 1024 }[unite];
  }
  if (options.pid) return Number(readFileSync(`/proc/${options.pid}/status`, "utf8").match(/VmRSS:\s+(\d+)/)[1]) / 1024;
  return null;
}

const mesures = new Map(chemins.map((c) => [c, { temps: [], statuts: {} }]));
const avant = memoire();
let pic = avant;
const releve = setInterval(() => {
  const m = memoire();
  if (m !== null) pic = Math.max(pic, m);
}, 3000);

const fin = Date.now() + duree;
let i = 0;
async function visiteur() {
  while (Date.now() < fin) {
    const chemin = chemins[i++ % chemins.length];
    const mesure = mesures.get(chemin);
    const debut = performance.now();
    let statut;
    try {
      const reponse = await fetch(new URL(chemin, url), { headers: entetes, redirect: "manual", signal: AbortSignal.timeout(30_000) });
      await reponse.arrayBuffer();
      statut = reponse.status;
    } catch (erreur) {
      statut = erreur.name;
    }
    mesure.temps.push(performance.now() - debut);
    mesure.statuts[statut] = (mesure.statuts[statut] ?? 0) + 1;
  }
}
await Promise.all(Array.from({ length: paralleles }, visiteur));
clearInterval(releve);

const rang = (t, p) => Math.round(t[Math.min(t.length - 1, Math.floor((p / 100) * t.length))]);
console.log(`${paralleles} requêtes en parallèle pendant ${duree / 1000} s`);
console.log("chemin | requêtes | par seconde | médiane ms | p95 ms | p99 ms | max ms | statuts");
let erreurs = 0;
for (const [chemin, { temps, statuts }] of mesures) {
  temps.sort((a, b) => a - b);
  erreurs += Object.entries(statuts).reduce((n, [s, c]) => (/^[23]/.test(s) ? n : n + c), 0);
  console.log([chemin, temps.length, (temps.length / (duree / 1000)).toFixed(1), rang(temps, 50), rang(temps, 95), rang(temps, 99), rang(temps, 100), JSON.stringify(statuts)].join(" | "));
}
const total = [...mesures.values()].reduce((n, m) => n + m.temps.length, 0);
console.log(`total : ${total} requêtes, ${(total / (duree / 1000)).toFixed(1)} par seconde`);
if (avant !== null) console.log(`mémoire Mio : avant ${Math.round(avant)}, pic ${Math.round(pic)}, après ${Math.round(memoire())}`);
if (erreurs) {
  console.log(`${erreurs} réponse(s) en erreur.`);
  process.exitCode = 1;
}
