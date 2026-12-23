import { PrismaClient, type Prisma } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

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

// Serveur maison : `DATABASE_DRIVER=native` parle à un PostgreSQL ordinaire avec le
// moteur Prisma. Absent ou toute autre valeur : adaptateur Neon, comme sur Vercel.
const options: Prisma.PrismaClientOptions = testDatabaseUrl
  ? { datasourceUrl: testDatabaseUrl }
  : process.env.DATABASE_DRIVER === "native"
    ? {}
    : { adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }) };
export const prisma = globalForPrisma.prisma ?? new PrismaClient(options);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
