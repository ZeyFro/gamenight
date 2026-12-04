// S07 — logique pure de l'audit des secrets dans l'historique Git.
//
// Aucune valeur de secret ne sort d'ici : `findMatches` ne renvoie qu'un
// TYPE, un DÉTAIL non secret (ex. « hôte local ») et une empreinte courte
// (sha256 tronqué) qui sert seulement à dédupliquer. `formatFindings` ne
// rend jamais la valeur trouvée, même partiellement.
import { createHash } from "node:crypto";

/**
 * Motifs recherchés dans les lignes AJOUTÉES de chaque commit.
 * `severity` : high (à faire tourner), medium (à vérifier), low (bruit connu).
 */
export const SECRET_PATTERNS = [
  {
    type: "discord-bot-token",
    severity: "high",
    // Jeton de bot Discord : préfixe M/N, 3 segments séparés par des points.
    regex: /\b[MN][A-Za-z\d]{23,25}\.[\w-]{6,7}\.[\w-]{27,39}\b/g,
  },
  {
    type: "discord-webhook",
    severity: "high",
    regex: /https:\/\/discord(?:app)?\.com\/api\/webhooks\/\d{5,}\/[\w-]{20,}/g,
  },
  {
    type: "postgres-uri",
    severity: "high",
    // Chaîne de connexion avec un mot de passe non vide.
    regex: /\bpostgres(?:ql)?:\/\/[^\s:@/"'`]+:[^\s@/"'`]+@[^\s"'`\\]+/g,
  },
  {
    type: "cron-secret",
    severity: "high",
    regex: /\bCRON_SECRET\s*[=:]\s*["']?([A-Za-z0-9_\-]{16,})["']?/g,
  },
  {
    type: "github-token",
    severity: "high",
    regex: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  },
  {
    type: "aws-access-key",
    severity: "high",
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    type: "openai-key",
    severity: "high",
    regex: /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  },
  {
    type: "private-key",
    severity: "high",
    regex: /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----/g,
  },
  {
    type: "assigned-secret",
    severity: "medium",
    // Clé/valeur explicite : api_key=…, password: "…", token=… (valeur ≥ 12).
    regex: /\b(?:api[_-]?key|apikey|secret|token|password|passwd|pwd)\b\s*[=:]\s*["']([^"'\s]{12,})["']/gi,
  },
];

const PLACEHOLDER = /(?:\$\{|process\.env|<[^>]*>|\b(?:example|exemple|placeholder|dummy|fake|factice|test|tests|changeme|change_me|xxxx|your[-_]|votre|motdepasse|password123|secret123|abc123|todo)\b)/i;
const LOCAL_HOST = /(?:^|@)(?:127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0|host\.docker\.internal|db)(?::|\/|$)/i;
/** Mot de passe d'une URL PostgreSQL : entre « : » et « @ ». */
const PG_PASSWORD = /^postgres(?:ql)?:\/\/[^\s:@/"'`]+:([^\s@/"'`]+)@/i;

/** Empreinte non réversible, pour dédupliquer sans jamais afficher la valeur. */
export function fingerprint(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 8);
}

/** Détail non secret : seulement la classe de l'hôte pour une URL PostgreSQL. */
function detailFor(type, value) {
  if (type === "postgres-uri") return LOCAL_HOST.test(value) ? "hôte local (boucle locale)" : "hôte distant";
  if (type === "discord-webhook") return "webhook Discord";
  if (type === "cron-secret") return "variable CRON_SECRET affectée";
  if (type === "assigned-secret") return "affectation clé/valeur";
  return "motif technique";
}

/**
 * Analyse UNE ligne ajoutée. Renvoie [] ou des constats sans la valeur.
 * `line` doit être la ligne brute (sans le « + » du diff).
 */
export function findMatches(line, file = "") {
  const out = [];
  for (const pattern of SECRET_PATTERNS) {
    // `lastIndex` est propre à chaque RegExp globale : on le remet à zéro.
    pattern.regex.lastIndex = 0;
    let match;
    while ((match = pattern.regex.exec(line)) !== null) {
      const value = match[0];
      // Pour une URL PostgreSQL, on n'examine QUE le mot de passe : le nom
      // d'hôte peut contenir « example » ou « test » sans que le secret soit
      // factice, et inversement.
      const pgPassword = pattern.type === "postgres-uri" ? PG_PASSWORD.exec(value)?.[1] : null;
      if (pattern.type === "postgres-uri" ? !pgPassword || PLACEHOLDER.test(pgPassword) : PLACEHOLDER.test(value)) continue;
      const local = pattern.type === "postgres-uri" && LOCAL_HOST.test(value);
      out.push({
        type: pattern.type,
        severity: local ? "low" : pattern.severity,
        detail: detailFor(pattern.type, value),
        fingerprint: fingerprint(value),
        file,
      });
      // Une même ligne peut contenir le motif une seule fois de façon utile.
      break;
    }
  }
  return out;
}

/**
 * Ligne de rapport EXPURGÉE : commit, date, fichier, type, détail, empreinte.
 * Jamais la valeur, jamais un extrait de la valeur.
 */
export function formatFinding(finding) {
  const where = finding.file || "(fichier inconnu)";
  return `${finding.shortSha ?? finding.sha.slice(0, 8)} | ${finding.date ?? "—"} | ${where} | ${finding.type} (${finding.severity}) | ${finding.detail} | empreinte ${finding.fingerprint}`;
}

/** Dédoublonne par (commit, fichier, type, empreinte) et trie du plus récent au plus ancien. */
export function dedupeFindings(findings) {
  const seen = new Set();
  const out = [];
  for (const finding of findings) {
    const key = [finding.sha, finding.file, finding.type, finding.fingerprint].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(finding);
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Compte par type et par gravité (pour la synthèse du rapport). */
export function summarize(findings) {
  const byType = {};
  const bySeverity = { high: 0, medium: 0, low: 0 };
  for (const finding of findings) {
    byType[finding.type] = (byType[finding.type] ?? 0) + 1;
    bySeverity[finding.severity] = (bySeverity[finding.severity] ?? 0) + 1;
  }
  return { total: findings.length, byType, bySeverity };
}
