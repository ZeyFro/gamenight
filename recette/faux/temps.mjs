// Écrit le décalage lu par temps.c. Lancé SANS LD_PRELOAD : Date.now() est ici l'heure réelle.
import { closeSync, openSync, readFileSync, writeSync } from "node:fs";

const FICHIER = "/temps/decalage";
const lire = () => Number(readFileSync(FICHIER).readBigInt64LE(0));
const ecrire = (secondes) => {
  const octets = Buffer.alloc(8);
  octets.writeBigInt64LE(BigInt(Math.round(secondes)));
  // En place, jamais recréé : les processus gardent le fichier projeté en mémoire.
  const fd = openSync(FICHIER, "r+");
  writeSync(fd, octets, 0, 8, 0);
  closeSync(fd);
};
/** Minutes d'avance de Paris sur UTC à cet instant. */
const avanceParis = (ms) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
};
const UNITES = { s: 1, min: 60, h: 3600, j: 86400, sem: 604800 };

const demande = process.argv.slice(2).join(" ").trim();
const relatif = /^([+-]\d+)\s*(s|min|h|j|sem)$/.exec(demande);
const absolu = /^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d\d):(\d\d)(?::(\d\d))?)?$/.exec(demande);
if (demande === "reel" || demande === "réel") ecrire(0);
else if (relatif) ecrire(lire() + Number(relatif[1]) * UNITES[relatif[2]]);
else if (absolu) {
  const [, a, m, j, h = 0, min = 0, s = 0] = absolu.map((x) => (x === undefined ? undefined : Number(x)));
  const mur = Date.UTC(a, m - 1, j, h, min, s);
  if (new Date(mur).getUTCDate() !== j || new Date(mur).getUTCMonth() !== m - 1) { console.error(`Date impossible : ${demande}`); process.exit(1); }
  // Deux passes : l'avance de Paris dépend de l'instant cherché (heure d'été).
  let instant = mur - avanceParis(mur);
  instant = mur - avanceParis(instant);
  // Arrondi vers le haut : jamais une fraction de seconde AVANT l'heure demandée.
  ecrire(Math.ceil((instant - Date.now()) / 1000));
} else if (demande) {
  console.error('Attendu : "AAAA-MM-JJ HH:MM" (Paris), +1j, -2h, +30min, +1sem ou reel');
  process.exit(1);
}
const decalage = lire();
const maintenant = new Date(Date.now() + decalage * 1000);
console.log(`${maintenant.toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "full", timeStyle: "medium" })} (Paris)${decalage ? "" : ", heure réelle"}`);
