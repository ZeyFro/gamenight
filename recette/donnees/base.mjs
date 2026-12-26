// Accès commun à la base de recette. GN_CODE = checkout testé, qui fournit @prisma/client (défaut : ce dépôt).
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const CODE = resolve(process.env.GN_CODE || resolve(dirname(fileURLToPath(import.meta.url)), "../.."));
export const exiger = createRequire(`${CODE}/package.json`);

const HOTES = ["127.0.0.1", "localhost", "base"];
/** Refuse toute base qui n'est pas la base jetable de la recette. Aucune valeur de l'URL n'est affichée. */
export function verifierBase(url) {
  let cible;
  try { cible = new URL(url ?? ""); } catch { throw new Error("Refus : DATABASE_URL absente ou illisible."); }
  const nom = decodeURIComponent(cible.pathname.slice(1));
  // `?host=` et `?hostaddr=` remplaceraient l'hôte vérifié ici : refusés.
  const detour = [...cible.searchParams.keys()].some((cle) => /^host/i.test(cle));
  if (!/^postgres(ql)?:$/.test(cible.protocol) || detour || !HOTES.includes(cible.hostname) || !/^gamenight_recette[a-z0-9_]*$/.test(nom)) {
    throw new Error("Refus : seule une base « gamenight_recette* » sur 127.0.0.1, localhost ou l'hôte docker « base » est acceptée.");
  }
  return url;
}

export function ouvrirBase(url = process.env.DATABASE_URL) {
  verifierBase(url);
  const { PrismaClient } = exiger("@prisma/client");
  return new PrismaClient({ datasourceUrl: url });
}

/** Modèles et champs connus du checkout testé : ce qui n'existe pas encore est ignoré avec un message. */
export function schemaConnu() {
  const { Prisma } = exiger("@prisma/client");
  return new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name[0].toLowerCase() + m.name.slice(1), new Set(m.fields.map((f) => f.name))]));
}

export const JOUR = 86_400_000;
export const HEURE = 3_600_000;
const paris = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "medium" });
/** L'appli range les dates de soirée en « heure du mur » : les chiffres de Paris écrits comme de l'UTC. */
export const heureMur = (instant) => new Date(`${paris.format(instant).replace(" ", "T")}Z`);
export const jourParis = (instant) => paris.format(instant).slice(0, 10);
/** Minuit de Paris du jour AAAA-MM-JJ, en instant réel. */
export function minuitParis(jour) {
  for (const h of [2, 1]) {
    const essai = new Date(Date.parse(`${jour}T00:00:00Z`) - h * HEURE);
    if (jourParis(essai) === jour && jourParis(new Date(+essai - 1)) !== jour) return essai;
  }
  throw new Error(`Minuit de Paris introuvable : ${jour}`);
}
/** Semaine ISO « AAAA-Wnn » d'un jour, comme les missions et la boutique. */
export function cleSemaine(jour) {
  const d = new Date(`${jour}T00:00:00Z`);
  const jeudi = new Date(+d + (4 - (d.getUTCDay() || 7)) * JOUR);
  const n = Math.floor((jeudi - Date.UTC(jeudi.getUTCFullYear(), 0, 1)) / JOUR / 7) + 1;
  return `${jeudi.getUTCFullYear()}-W${String(n).padStart(2, "0")}`;
}
