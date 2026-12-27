import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { readRollback, replayNames, rollbackNames, sqlStatements, thenStatements } from "./migrations-rollback-files";

/**
 * Répétition du guide « Retour arrière d'une migration » (docs/MIGRATIONS.md) avec le vrai `prisma migrate deploy`,
 * sur une base jetable créée pour l'occasion à côté de la base de test. La requête exécutée est celle écrite dans le
 * guide. 127.0.0.1 uniquement, jamais Neon.
 */
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (!["postgres:", "postgresql:"].includes(target.protocol) || target.hostname !== "127.0.0.1" || target.searchParams.has("host")) {
    throw new Error("PostgreSQL loopback isolé requis");
  }
}

const run = promisify(execFile);
const database = `gamenight_guide_${process.pid}`;
const guide = readFileSync("docs/MIGRATIONS.md", "utf8");
const section = guide.slice(guide.indexOf("## Retour arrière d'une migration"), guide.indexOf("## Procédure de fusion"));
const query = section.match(/```sql\n([\s\S]*?);\n```/)?.[1] ?? "";

describe.skipIf(!url)("retour arrière : remettre la fonction en suivant le guide", () => {
  let admin: PrismaClient;
  let db: PrismaClient;
  let target: string;
  const deploy = async () => (await run("npx", ["prisma", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: target } })).stdout;

  beforeAll(async () => {
    const { PrismaClient } = await import("@prisma/client");
    admin = new PrismaClient({ datasourceUrl: url });
    await admin.$executeRawUnsafe(`CREATE DATABASE "${database}"`);
    const copy = new URL(url!);
    copy.pathname = `/${database}`;
    target = copy.toString();
    await deploy();
    db = new PrismaClient({ datasourceUrl: target });
  }, 120_000);

  afterAll(async () => {
    await db?.$disconnect();
    await admin?.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await admin?.$disconnect();
  }, 120_000); // supprimer la base force un point de contrôle : plus de 10 s sur la CI


  const tables = async () => (await db.$queryRaw<{ t: string }[]>`
    SELECT table_name || '.' || column_name AS t FROM information_schema.columns WHERE table_schema = 'public' ORDER BY t`).map((row) => row.t);

  it("le guide donne la requête à exécuter, et aucun retour arrière ne conseille « migrate resolve »", () => {
    expect(query).toContain(`DELETE FROM "_prisma_migrations"`);
    for (const name of rollbackNames()) expect(readRollback(name), name).not.toContain("migrate resolve");
  });

  // Une table seule, puis une chaîne de migrations dépendantes.
  it.each(["20261121100000_account_deletion_log", "20261222100000_shop_offer"])("%s", async (name) => {
    const script = readRollback(name);
    const names = [name, ...replayNames(script)];
    const before = await tables();
    for (const statement of sqlStatements(script)) await db.$executeRawUnsafe(statement);

    // Sans toucher à l'historique, Prisma ne rejoue rien : c'est ce qui rend le retour arrière stable (#1245).
    expect(await deploy()).toContain("No pending migrations");
    expect(await tables()).not.toEqual(before);

    const rows = await db.$queryRawUnsafe<unknown[]>(query.replace("'<nom>'", names.map((n) => `'${n}'`).join(", ")));
    expect(rows).toHaveLength(names.length);
    await deploy();
    for (const statement of thenStatements(script)) await db.$executeRawUnsafe(statement);
    expect(await tables()).toEqual(before);
  }, 120_000);
});
