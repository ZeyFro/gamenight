// Heure simulée et tâches planifiées, pour temps.mjs et steam.mjs.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FAUX, db, egal, horloge } from "./commun.mjs";

const script = (nom) => fileURLToPath(new URL(`../${nom}`, import.meta.url));
if (!existsSync(script("temps.sh"))) { console.log("Ignoré : recette/temps.sh absent (l'environnement Docker est nécessaire)."); await db.$disconnect(); process.exit(0); }
export const lancer = (nom, ...args) => execFileSync("bash", [script(nom), ...args], { encoding: "utf8" }).trim();
export const tache = (nom) => lancer("tache.sh", nom);
export const journal = async (motif, depuis = 0) => (await (await fetch(`${FAUX}/__journal?hote=discord.com&depuis=${depuis}`)).json()).filter((l) => l.n > depuis && ["POST", "PATCH"].includes(l.methode) && motif.test(JSON.stringify(l.corps ?? "")));
export const dernier = async () => Math.max(0, ...(await (await fetch(`${FAUX}/__journal`)).json()).map((l) => l.n));

/** « AAAA-MM-JJ HH:MM » à Paris pour un jour civil décalé. */
export const paris = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(ms);
export const jour = (n) => paris(Date.UTC(...aujourdhui.map((v, i) => v + (i === 1 ? -1 : i === 2 ? n : 0)), 12)).slice(0, 10);
export const aujourdhui = paris(Date.now()).slice(0, 10).split("-").map(Number);
export const [annee, mois] = aujourdhui;
export const premier = (n) => new Date(Date.UTC(annee, mois - 1 + n, 1)).toISOString().slice(0, 10);
export const versLundi = ((8 - new Date(Date.UTC(annee, mois - 1, aujourdhui[2])).getUTCDay()) % 7) || 7;
export const finTour = [[annee, 4], [annee, 7], [annee, 9], [annee, 12], [annee + 1, 4]].map(([a, m]) => `${a}-${String(m).padStart(2, "0")}-01`).find((d) => d > premier(1));

export async function regler(quand) {
  if (quand.endsWith("maintenant")) return;
  lancer("temps.sh", quand);
  const [{ t }] = await db.$queryRaw`SELECT now() AS t`;
  horloge.avance = t.getTime() - Date.now();
  egal(paris(t).slice(0, 13), quand.slice(0, 13), "heure de la base");
}
