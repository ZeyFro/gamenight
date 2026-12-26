import { prisma } from "@/lib/prisma";

/**
 * Alerte avant saturation de l'hébergement gratuit (décision de Maxime Q11–Q12, 23/11/2026, docs/HEBERGEMENT.md).
 * Interrupteur `HOSTING_ALERT_ENABLED` : éteint par défaut, actif seulement si la valeur vaut exactement `true`.
 *
 * Mesures, en LECTURE SEULE. Seuils : 70 % = alerte, 90 % = critique.
 *  - taille de la base (`pg_database_size`), par SQL, avec la connexion existante, sans clé supplémentaire ;
 *  - temps de calcul Neon du mois (100 h CU sur l'offre gratuite), SEULEMENT si `HOSTING_COMPUTE_ENABLED=true` avec
 *    `NEON_API_URL`, `NEON_API_KEY` et `NEON_PROJECT_ID` : aucun moyen de le lire par SQL, seule l'API Neon le donne
 *    (`compute_time_seconds` du projet, valeur approchée). Cet appel ne réveille pas la base.
 *    ATTENTION : Neon n'a pas de clé en lecture seule. La moins puissante, limitée à un projet, peut tout modifier et
 *    effacer DANS ce projet (docs/HEBERGEMENT.md). Sans clé : relevé à la main (Neon → Billing), rappelé par `manual`.
 */
export const HOSTING_WARN_PERCENT = 70;
export const HOSTING_CRITICAL_PERCENT = 90;
/** Offre gratuite de Neon relevée dans docs/HEBERGEMENT.md ; la limite se corrige par variable si Neon la change. Sans objet avec `DATABASE_DRIVER=native`. */
export const DEFAULT_STORAGE_LIMIT_BYTES = 1024 ** 3;
export const DEFAULT_COMPUTE_LIMIT_CU_HOURS = 100;

export type UsageLevel = "ok" | "warn" | "critical" | "unknown";
export interface UsageMetric {
  key: "storage" | "compute";
  label: string;
  used: number | null;
  /** `null` : aucun plafond connu (PostgreSQL local sans `HOSTING_STORAGE_LIMIT_BYTES`). */
  limit: number | null;
  unit: "octets" | "secondes CU";
  percent: number | null;
  level: UsageLevel;
}
export interface HostingUsageReport {
  metrics: UsageMetric[];
  level: UsageLevel;
  /** Mesures non automatisables, à relever à la main. */
  manual: string[];
}

type Env = Record<string, string | undefined>;

export function isHostingAlertEnabled(env: Env = process.env): boolean {
  return env.HOSTING_ALERT_ENABLED === "true";
}

/** Le temps de calcul se lit seulement sur Neon, interrupteur allumé ET adresse, clé et projet fournis. */
export function isComputeMeasureEnabled(env: Env = process.env): boolean {
  return env.HOSTING_COMPUTE_ENABLED === "true" && env.DATABASE_DRIVER !== "native" && Boolean(env.NEON_API_URL && env.NEON_API_KEY && env.NEON_PROJECT_ID);
}

function positiveNumber<T>(raw: string | undefined, fallback: T): number | T {
  const value = Number(raw);
  return raw !== undefined && raw.trim() !== "" && Number.isFinite(value) && value > 0 ? value : fallback;
}

export function levelForPercent(percent: number | null): UsageLevel {
  if (percent === null || !Number.isFinite(percent)) return "unknown";
  if (percent >= HOSTING_CRITICAL_PERCENT) return "critical";
  return percent >= HOSTING_WARN_PERCENT ? "warn" : "ok";
}

function metric(key: UsageMetric["key"], label: string, unit: UsageMetric["unit"], used: number | null, limit: number | null): UsageMetric {
  const percent = used === null || limit === null ? null : Math.round((used / limit) * 1000) / 10;
  return { key, label, used, limit, unit, percent, level: levelForPercent(percent) };
}

/** La pire mesure l'emporte ; une mesure inconnue empêche de dire « ok ». */
function worstLevel(levels: UsageLevel[]): UsageLevel {
  return (["critical", "warn", "unknown"] as const).find((level) => levels.includes(level)) ?? "ok";
}

/** Module pur : évalue les mesures contre les limites (variables facultatives). */
export function evaluateHostingUsage(measures: { storageBytes: number | null; computeSeconds?: number | null }, env: Env = process.env): HostingUsageReport {
  const neon = env.DATABASE_DRIVER !== "native";
  const storageLimit = positiveNumber(env.HOSTING_STORAGE_LIMIT_BYTES, neon ? DEFAULT_STORAGE_LIMIT_BYTES : null);
  const metrics = [metric("storage", neon ? "Stockage de la base (Neon)" : "Stockage de la base", "octets", measures.storageBytes, storageLimit)];
  const compute = isComputeMeasureEnabled(env);
  if (compute) {
    const hours = positiveNumber(env.HOSTING_COMPUTE_LIMIT_CU_HOURS, DEFAULT_COMPUTE_LIMIT_CU_HOURS);
    metrics.push(metric("compute", "Temps de calcul Neon du mois", "secondes CU", measures.computeSeconds ?? null, hours * 3600));
  }
  return {
    metrics,
    level: worstLevel(metrics.map((m) => m.level)),
    manual: neon && !compute ? ["Temps de calcul Neon du mois (100 h sur l'offre gratuite) : à relever à la main dans Neon → Billing"] : [],
  };
}

/** Temps de calcul du mois en secondes CU, par l'API Neon. Les erreurs ne citent jamais la clé. */
export async function readNeonComputeSeconds(env: Env = process.env): Promise<number> {
  const base = env.NEON_API_URL ?? "";
  const project = env.NEON_PROJECT_ID ?? "";
  const key = (env.NEON_API_KEY ?? "").trim();
  if (!base.startsWith("https://")) throw new Error("NEON_API_URL doit commencer par https://");
  if (!/^[a-z0-9-]+$/.test(project)) throw new Error("NEON_PROJECT_ID mal formé");
  // Vérifiée ici : sur une valeur impossible, fetch recopie la clé dans son message, qui irait au journal.
  if (!/^[!-~]+$/.test(key)) throw new Error("NEON_API_KEY mal formée (espace ou retour à la ligne)");
  const response = await fetch(`${base.replace(/\/+$/, "")}/projects/${project}`, {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`API Neon : HTTP ${response.status}`);
  const body = (await response.json()) as { project?: { compute_time_seconds?: unknown } };
  const seconds = body.project?.compute_time_seconds;
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) throw new Error("API Neon : temps de calcul illisible");
  return seconds;
}

/** Taille de la base courante (octets). Lève une erreur si la lecture échoue : jamais avalée, l'appelant la journalise. */
export async function readDatabaseSizeBytes(): Promise<number> {
  const rows = await prisma.$queryRaw<{ size: bigint | number | string }[]>`SELECT pg_database_size(current_database())::bigint AS size`;
  const size = Number(rows[0]?.size);
  if (!Number.isFinite(size) || size < 0) throw new Error("taille de base illisible");
  return size;
}
