// Usage : node scripts/etat-non-perte.mjs [ref-base]
// Vérifie qu'une réorganisation de docs/ETAT.md n'a perdu aucune information :
// pour chaque ligne, l'ID, le statut et la preuve doivent être retrouvés à l'identique
// (preuve exacte, ou préfixe exact + texte intégral conservé dans le journal).
// Code 1 si un ID, un statut ou une preuve manque.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "origin/main";
const before = execFileSync("git", ["show", `${base}:docs/ETAT.md`], { encoding: "utf8" });
const after = ["docs/ETAT.md", "docs/ETAT_VERT.md"].map((f) => readFileSync(f, "utf8")).join("\n");
const journal = readFileSync("docs/journal/2026-11-30-operateur.md", "utf8");

/** Les emoji de statut portent parfois un sélecteur de variante (U+FE0F) : on le retire. */
const norm = (s) => s.replace(/\uFE0F/g, "").trim();

/** Lignes du tableau : ID, statut, preuve. Tolère la ligne C020 (sans colonne « Reste »). */
function rows(markdown) {
  const out = [];
  for (const line of markdown.split("\n")) {
    const cells = line.split("|");
    if (cells.length < 10) continue;
    const id = norm(cells[1]);
    if (!/^[A-Z]\d{2,3}$/.test(id)) continue;
    const status = norm(cells[4]);
    if (!["✅", "🟡", "❌", "⬜", "🚫"].includes(status)) continue;
    out.push({ id, status, proof: (cells[8] ?? "").trim(), reste: (cells[9] ?? "").trim() });
  }
  return out;
}

const old = new Map(rows(before).map((r) => [r.id, r]));
const now = new Map(rows(after).map((r) => [r.id, r]));

const problems = [];
const missing = [...old.keys()].filter((id) => !now.has(id));
const added = [...now.keys()].filter((id) => !old.has(id));
if (missing.length) problems.push(`IDs disparus : ${missing.join(", ")}`);
if (added.length) problems.push(`IDs apparus : ${added.join(", ")}`);

let exact = 0;
let truncated = 0;
let restesArchived = 0;
for (const [id, o] of old) {
  const n = now.get(id);
  if (!n) continue;
  if (n.status !== o.status) problems.push(`${id} : statut ${o.status} → ${n.status}`);
  if (n.proof === o.proof) {
    exact += 1;
  } else {
    const suffix = " […]";
    const prefix = n.proof.slice(0, n.proof.indexOf(suffix));
    if (o.proof.startsWith(prefix) && journal.includes(o.proof)) truncated += 1;
    else problems.push(`${id} : preuve introuvable à l'identique (ni exacte, ni préfixe + journal)`);
  }
  // La colonne « Reste » est aussi une information : elle doit être intacte ou archivée.
  if (n.reste !== o.reste) {
    restesArchived += 1;
    const cut = n.reste.slice(0, n.reste.indexOf(" […]"));
    if (!(o.reste.startsWith(cut) && journal.includes(o.reste))) {
      problems.push(`${id} : colonne « Reste » introuvable à l'identique`);
    }
  }
}

const total = old.size;
console.log(`Lignes avant : ${total} · après : ${now.size}`);
console.log(`Preuves exactes : ${exact} · preuves tronquées dont le texte intégral est dans le journal : ${truncated}`);
console.log(`Colonnes « Reste » archivées dans le journal : ${restesArchived}`);
console.log(`Statuts : ${[...old.entries()].filter(([id, o]) => now.get(id)?.status === o.status).length}/${total} identiques`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("Non-perte vérifiée : aucun ID, statut ni preuve perdu.");
