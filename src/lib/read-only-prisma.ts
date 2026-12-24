import { Prisma, type PrismaClient } from "@prisma/client";
import { ReadOnlyError } from "@/lib/read-only";

/** Seules lectures permises. Toute opération inconnue (nouvelle version de Prisma) est refusée. */
const READS = new Set([
  "findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy",
]);

const RAW_WRITES = new RegExp(
  "\\b(insert|update|delete|merge|truncate|alter|create|drop|grant|revoke|copy|call|do|lock|into|vacuum|reindex|refresh|" +
  "nextval|setval|set_config|pg_(try_)?advisory\\w*|pg_notify|lo_\\w+|dblink\\w*)\\b|\\bfor\\s+(no\\s+key\\s+|key\\s+)?(update|share)\\b",
  "i",
);

/** Vrai seulement pour une requête unique de lecture, sans verrou (`FOR UPDATE`, verrou consultatif) ni séquence. */
export function isReadOnlySql(sql: string): boolean {
  const bare = sql
    .replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, " ")
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/"(?:[^"]|"")*"/g, " identifiant ")
    .trim()
    .replace(/;$/, "");
  return /^(select|with|show)\b/i.test(bare) && !bare.includes(";") && !RAW_WRITES.test(bare);
}

const SHARE_LOCK = /\bFOR\s+(?:KEY\s+)?SHARE\b(?:\s+OF\s+"?\w+"?(?:\s*,\s*"?\w+"?)*)?(?:\s+(?:NOWAIT|SKIP\s+LOCKED))?/gi;

/**
 * Plusieurs pages relisent un droit d'accès avec `FOR SHARE` (« que personne ne le change pendant ma lecture »). PostgreSQL
 * refuse ce verrou à une connexion en lecture seule, alors que la page ne fait que lire : on le retire, rien d'autre.
 * `FOR UPDATE` annonce une écriture et reste refusé.
 */
function withoutShareLocks(args: unknown): unknown {
  if (Array.isArray(args)) return typeof args[0] === "string" ? [args[0].replace(SHARE_LOCK, ""), ...args.slice(1)] : args;
  const { strings, values } = (args ?? {}) as { strings?: string[]; values?: unknown[] };
  return Array.isArray(strings) && Array.isArray(values) ? Prisma.sql(strings.map((part) => part.replace(SHARE_LOCK, "")), ...values) : args;
}

/** Texte SQL d'un `$queryRaw` (objet `Sql`) ou d'un `$queryRawUnsafe` (tableau). Forme inconnue : chaîne vide, donc refus. */
function rawSql(args: unknown): string {
  if (Array.isArray(args)) return typeof args[0] === "string" ? args[0] : "";
  const strings = (args as { strings?: unknown } | null)?.strings;
  return Array.isArray(strings) ? strings.join(" $ ") : "";
}

/**
 * Dernière barrière du mode lecture seule (H03) : toute écriture lève `ReadOnlyError` avant d'atteindre PostgreSQL.
 * Les clients dérivés (`$extends` par communauté, clients de transaction) en héritent.
 */
export function guardReadOnly(client: PrismaClient): PrismaClient {
  const guarded = client.$extends({
    name: "read-only",
    query: {
      $allOperations({ model, operation, args, query }) {
        const safeArgs = operation.startsWith("$queryRaw") ? (withoutShareLocks(args) as typeof args) : args;
        const sql = model ? "" : rawSql(safeArgs);
        const allowed = model ? READS.has(operation) : operation.startsWith("$queryRaw") && isReadOnlySql(sql);
        // Le modèle SQL (jamais ses valeurs) suffit à retrouver l'appel dans les journaux.
        if (!allowed) throw new ReadOnlyError(model ? `${model}.${operation}` : `${operation} ${sql.replace(/\s+/g, " ").trim().slice(0, 120)}`);
        return query(safeArgs);
      },
    },
  });
  return guarded as unknown as PrismaClient;
}
