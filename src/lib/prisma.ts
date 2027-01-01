import { PrismaClient, type Prisma } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { isReadOnlyMode } from "@/lib/read-only";
import { guardReadOnly } from "@/lib/read-only-prisma";
import { relireSiCoupee } from "@/lib/prisma-reconnect";

// `next start` impose NODE_ENV=production : la recette navigatrice a donc
// besoin d'une dérogation explicite pour viser son PostgreSQL jetable. Elle
// exige RECETTE_E2E=true (posé uniquement par le harnais Playwright, jamais
// par Vercel) et ne vaut que pour une URL locale, vérifiée ci-dessous.
const recetteDatabaseUrl =
  process.env.RECETTE_E2E === "true" ? process.env.TEST_DATABASE_URL : undefined;
const testDatabaseUrl =
  process.env.NODE_ENV !== "production" ? process.env.TEST_DATABASE_URL : recetteDatabaseUrl;
if (testDatabaseUrl) {
  const url = new URL(testDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    throw new Error("TEST_DATABASE_URL doit désigner un PostgreSQL local de recette.");
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/** Un seul processus = un seul pool : taille fixe si l'URL ne la donne pas, plutôt que « nombre de cœurs × 2 + 1 ». */
export const NATIVE_CONNECTION_LIMIT = 10;
export function withConnectionLimit(raw: string | undefined): string | undefined {
  if (!raw || /[?&]connection_limit=/.test(raw)) return raw;
  return `${raw}${raw.includes("?") ? "&" : "?"}connection_limit=${NATIVE_CONNECTION_LIMIT}`;
}

// Serveur maison : `DATABASE_DRIVER=native` parle à un PostgreSQL ordinaire avec le
// moteur Prisma. Absent ou toute autre valeur : adaptateur Neon, comme sur Vercel.
// Une base endormie (Neon) met parfois plus de 5 s à répondre : le délai par défaut de Prisma (2 s d’attente, 5 s de
// durée) faisait échouer des crons. Les transactions qui fixent leurs propres délais gardent les leurs.
export const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 15_000 };
const options: Prisma.PrismaClientOptions = testDatabaseUrl
  ? { datasourceUrl: testDatabaseUrl }
  : process.env.DATABASE_DRIVER === "native"
    ? { datasourceUrl: withConnectionLimit(process.env.DATABASE_URL), transactionOptions: TRANSACTION_OPTIONS }
    : { adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }), transactionOptions: TRANSACTION_OPTIONS };
const createClient = () => {
  let client = new PrismaClient(options);
  // Autant d'essais que de connexions gardées : elles peuvent toutes être mortes.
  if (!testDatabaseUrl && process.env.DATABASE_DRIVER === "native") client = relireSiCoupee(client, NATIVE_CONNECTION_LIMIT);
  return isReadOnlyMode() ? guardReadOnly(client) : client;
};
export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
