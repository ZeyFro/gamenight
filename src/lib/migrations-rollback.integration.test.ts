import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { readMigration, readRollback, rollbackNames, sqlStatements } from "./migrations-rollback-files";

/**
 * Cahier §21.4 « validation de la bascule » : pour chaque retour arrière, sur la base de test, DANS UNE TRANSACTION
 * TOUJOURS ANNULÉE (le DDL PostgreSQL est transactionnel) : retour arrière, puis migration rejouée. Les deux doivent
 * passer sans erreur, et le schéma est inchangé à la fin. Jamais sur Neon (adresse 127.0.0.1 exigée).
 */
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (!["postgres:", "postgresql:"].includes(target.protocol) || target.hostname !== "127.0.0.1" || target.searchParams.has("host")) {
    throw new Error("PostgreSQL loopback isolé requis");
  }
}

class Rollback extends Error {}

describe.skipIf(!url)("retours arrière des migrations : validés dans une transaction annulée", () => {
  let db: PrismaClient;
  beforeAll(async () => {
    const { PrismaClient } = await import("@prisma/client");
    db = new PrismaClient({ datasourceUrl: url });
  });
  afterAll(async () => { await db?.$disconnect(); });

  const columns = () => db.$queryRaw<{ c: bigint }[]>`SELECT COUNT(*)::bigint AS c FROM information_schema.columns WHERE table_schema = 'public'`;

  it.each(rollbackNames().map(name => [name]))("%s : retour arrière puis migration rejouée", async name => {
    const [applied] = await db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM "_prisma_migrations" WHERE migration_name = ${name} AND finished_at IS NOT NULL`;
    expect(applied.n, `${name} doit être appliquée sur la base de test (prisma migrate deploy)`).toBe(BigInt(1));
    const before = await columns();
    await expect(db.$transaction(async tx => {
      for (const statement of sqlStatements(readRollback(name))) await tx.$executeRawUnsafe(statement);
      for (const statement of sqlStatements(readMigration(name))) await tx.$executeRawUnsafe(statement);
      throw new Rollback("annulation volontaire");
    }, { timeout: 20_000 })).rejects.toBeInstanceOf(Rollback);
    expect(await columns()).toEqual(before);
  });
});

/**
 * #1096 : après le retour arrière du TCG, la procédure écrite dans le script (lignes « rejouer : » et « puis : ») doit
 * rendre le schéma complet. Dans une transaction annulée.
 */
describe.skipIf(!url)("retour arrière du TCG : la procédure de retour en avant rend le schéma complet", () => {
  let db: PrismaClient;
  beforeAll(async () => {
    const { PrismaClient } = await import("@prisma/client");
    db = new PrismaClient({ datasourceUrl: url });
  });
  afterAll(async () => { await db?.$disconnect(); });

  const schema = (client: Pick<PrismaClient, "$queryRaw">) => client.$queryRaw<{ item: string }[]>`
    SELECT table_name || '.' || column_name AS item FROM information_schema.columns WHERE table_schema = 'public'
    UNION ALL SELECT t.typname || '=' || e.enumlabel FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
      JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public'
    ORDER BY item`;

  it("retour arrière, puis les migrations listées : mêmes tables et mêmes valeurs qu'avant", async () => {
    const tcg = "20261220020000_tcg_cartes_boosters";
    const script = readRollback(tcg);
    const replay = [tcg, ...[...script.matchAll(/^-- rejouer : (\S+)\s*$/gm)].map((match) => match[1])];
    const extra = [...script.matchAll(/^-- puis : (.+);\s*$/gm)].map((match) => match[1]);
    const before = await schema(db);
    let after: typeof before = [];
    await expect(db.$transaction(async tx => {
      for (const statement of sqlStatements(script)) await tx.$executeRawUnsafe(statement);
      for (const name of replay) for (const statement of sqlStatements(readMigration(name))) await tx.$executeRawUnsafe(statement);
      for (const statement of extra) await tx.$executeRawUnsafe(statement);
      after = await schema(tx);
      throw new Rollback("annulation volontaire");
    }, { timeout: 20_000 })).rejects.toBeInstanceOf(Rollback);
    expect(after).toEqual(before);
  });
});
