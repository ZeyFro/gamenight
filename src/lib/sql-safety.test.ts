import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Garde-fou S09 (docs/SECURITE.md § S09) : l'application n'utilise aucun SQL
 * brut non paramétré. `$queryRawUnsafe` / `$executeRawUnsafe` acceptent une
 * chaîne construite à la main — un identifiant ou un filtre venu d'une requête
 * HTTP y suffirait à injecter du SQL. Les seuls usages tolérés sont ceux des
 * scripts d'exploitation, hors de `src/`.
 *
 * `Prisma.raw` échappe la protection des gabarits : il est réservé à
 * `src/lib/account-deletion.ts`, où les noms de tables et de colonnes viennent
 * de listes constantes (plan de suppression), jamais d'une entrée utilisateur.
 */

const ROOT = "src";
const ALLOWED_PRISMA_RAW = new Set(["src/lib/account-deletion.ts"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name).replaceAll("\\", "/");
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!path.endsWith(".ts") && !path.endsWith(".tsx")) return [];
    if (path.includes(".test.") || path.includes(".spec.")) return [];
    return [path];
  });
}

const FILES = sourceFiles(ROOT);
const SOURCES = FILES.map((path) => ({ path, code: readFileSync(path, "utf8") }));

describe("S09 : SQL brut", () => {
  it("aucun $queryRawUnsafe / $executeRawUnsafe dans l'application", () => {
    const offenders = SOURCES.filter(({ code }) => /\$(?:query|execute)RawUnsafe\s*\(/.test(code)).map(
      ({ path }) => path
    );
    expect(offenders).toEqual([]);
  });

  it("Prisma.raw réservé au plan de suppression (identifiants de listes constantes)", () => {
    const offenders = SOURCES.filter(({ code }) => /Prisma\.raw\s*\(/.test(code))
      .map(({ path }) => path)
      .filter((path) => !ALLOWED_PRISMA_RAW.has(path));
    expect(offenders).toEqual([]);
  });

});
