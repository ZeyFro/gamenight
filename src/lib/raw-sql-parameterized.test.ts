import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * S09 — aucune requête SQL brute non paramétrée dans l'application.
 *
 * Prisma paramètre tout par défaut ; le risque vient uniquement des échappatoires
 * `$queryRawUnsafe` / `$executeRawUnsafe`, qui acceptent une chaîne construite.
 * Le code applicatif n'en contient aucune : tout SQL brut passe par `$queryRaw`
 * (gabarit étiqueté, valeurs liées). Les scripts d'exploitation et les tests
 * d'intégration, qui en utilisent légitimement, ne sont pas dans le périmètre —
 * cette règle parle du code qui sert les requêtes web.
 */
const ROOTS = ["src/app", "src/lib", "src/components"];
const UNSAFE = /\$(?:query|execute)RawUnsafe\b/;
const PARAMETERIZED = /\$(?:query|execute)Raw\b/;

function walk(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path = join(dir, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) return walk(path);
    return /\.(?:ts|tsx)$/.test(entry.name) && !/\.test\.(?:ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("S09 — SQL brut paramétré uniquement", () => {
  it("aucun appel $queryRawUnsafe/$executeRawUnsafe dans le code applicatif", () => {
    const offenders = ROOTS.flatMap(walk).filter((file) => UNSAFE.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("le SQL brut réellement utilisé passe par la forme paramétrée", () => {
    // Sinon le test précédent serait vert sans rien prouver (aucun SQL brut du tout).
    const parameterized = ROOTS.flatMap(walk).filter((file) => PARAMETERIZED.test(readFileSync(file, "utf8")));
    expect(parameterized.length).toBeGreaterThan(0);
  });
});
