#!/usr/bin/env node
// S07 — audit des secrets dans TOUT l'historique Git (aucune dépendance nouvelle).
//
// Parcourt `git log --all -p` et cherche, dans les lignes AJOUTÉES, des jetons
// Discord, clés API, chaînes de connexion PostgreSQL, CRON_SECRET et mots de
// passe. La sortie est EXPURGÉE : commit, date, fichier, type, jamais la valeur
// (seulement une empreinte sha256 tronquée, non réversible).
//
// Lecture seule : aucune écriture, aucune réécriture d'historique.
//
// Usage :
//   node scripts/audit-secrets-history.mjs            # rapport lisible
//   node scripts/audit-secrets-history.mjs --json     # JSON
//   node scripts/audit-secrets-history.mjs --limit 50 # 50 constats max
//
// Code de sortie : 0 toujours (un audit n'échoue pas sur un constat).
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { findMatches, dedupeFindings, formatFinding, summarize } from "./audit-secrets-history-lib.mjs";

const HEADER = "@@@GN-AUDIT@@@";
const args = process.argv.slice(2);
const json = args.includes("--json");
const limitIndex = args.indexOf("--limit");
const limit = limitIndex >= 0 ? Number.parseInt(args[limitIndex + 1], 10) : Infinity;

async function main() {
  if (typeof limit === "number" && Number.isFinite(limit) && limit <= 0) {
    console.error("--limit doit être un entier positif.");
    process.exit(2);
  }

  const child = spawn(
    "git",
    ["log", "--all", "-p", "--no-color", "--no-ext-diff", "--date=short", `--format=${HEADER}%H|%ad|%s`],
    { stdio: ["ignore", "pipe", "inherit"] },
  );

  const findings = [];
  let current = null;
  let file = "";
  let scannedCommits = 0;

  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line.startsWith(HEADER)) {
      const [sha, date, ...subject] = line.slice(HEADER.length).split("|");
      current = { sha, date, subject: subject.join("|") };
      scannedCommits += 1;
      file = "";
      continue;
    }
    if (/^diff --git /.test(line)) {
      file = "";
      continue;
    }
    if (line.startsWith("+++ ")) {
      const target = line.slice(4).trim();
      file = target === "/dev/null" ? "" : target.replace(/^b\//, "");
      continue;
    }
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    if (!current) continue;
    for (const match of findMatches(line.slice(1), file)) {
      findings.push({ ...match, sha: current.sha, date: current.date, shortSha: current.sha.slice(0, 8) });
    }
  }

  const code = await new Promise((resolve) => child.on("close", resolve));
  if (code !== 0) {
    console.error(`git log a échoué (code ${code}).`);
    process.exit(1);
  }

  const unique = dedupeFindings(findings);
  const kept = unique.slice(0, Number.isFinite(limit) ? limit : undefined);
  const summary = summarize(unique);

  if (json) {
    console.log(JSON.stringify({ scannedCommits, ...summary, findings: kept.map((f) => ({
      commit: f.shortSha, date: f.date, file: f.file, type: f.type, severity: f.severity,
      detail: f.detail, fingerprint: f.fingerprint,
    })) }, null, 2));
    return;
  }

  console.log(`Audit des secrets — ${scannedCommits} commits parcourus (git log --all -p)`);
  console.log(`Constats : ${summary.total} (haut ${summary.bySeverity.high} · moyen ${summary.bySeverity.medium} · bas ${summary.bySeverity.low})`);
  if (Object.keys(summary.byType).length) {
    console.log(`Par type : ${Object.entries(summary.byType).map(([type, n]) => `${type} ${n}`).join(" · ")}`);
  }
  console.log("Sortie expurgée : aucune valeur n'est affichée.\n");
  if (!kept.length) {
    console.log("Aucun secret trouvé dans l'historique.");
    return;
  }
  for (const finding of kept) console.log(formatFinding(finding));
  if (unique.length > kept.length) console.log(`\n… ${unique.length - kept.length} constat(s) supplémentaires (--limit).`);
}

await main();
