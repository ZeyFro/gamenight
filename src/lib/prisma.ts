import { PrismaClient, type Prisma } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

// Tests de recette : un PostgreSQL local réel remplace Neon, y compris sous
// `next start` (NODE_ENV=production). La garde ci-dessous interdit toute URL
// non locale, et la Production Vercel ne définit jamais TEST_DATABASE_URL.
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (testDatabaseUrl) {
  const url = new URL(testDatabaseUrl);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    throw new Error("TEST_DATABASE_URL doit désigner un PostgreSQL local de recette.");
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const options: Prisma.PrismaClientOptions = testDatabaseUrl
  ? { datasourceUrl: testDatabaseUrl }
  : { adapter: new PrismaNeon({ connectionString: process.env.DATABASE_URL }) };
export const prisma = globalForPrisma.prisma ?? new PrismaClient(options);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
