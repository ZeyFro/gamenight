// Ce qu'un composant client importe part dans le navigateur. Une seule constante prise dans un module serveur y emmène
// tout le module : /tower chargeait ainsi crypto et le stockage d'images (~120 Ko compressés).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const files: string[] = [];
(function walk(dir: string) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (/\.tsx?$/.test(file) && !/\.test\./.test(file)) files.push(path.normalize(file));
  }
})("src");

function resolve(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/") ? `src/${specifier.slice(2)}` : specifier.startsWith(".") ? path.join(path.dirname(from), specifier) : null;
  if (!base) return null;
  const found = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => base + end).find((file) => existsSync(file) && statSync(file).isFile());
  return found ? path.normalize(found) : null;
}

/** Imports qui restent après compilation (les `import type` disparaissent). */
function parse(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const imports: string[] = [];
  const directives = new Set<string>();
  for (const statement of source.statements) {
    if (ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression)) directives.add(statement.expression.text);
    if (!(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) || !statement.moduleSpecifier) continue;
    if (ts.isExportDeclaration(statement) && statement.isTypeOnly) continue;
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      const named = clause?.namedBindings;
      if (clause?.isTypeOnly) continue;
      if (clause && !clause.name && named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((item) => item.isTypeOnly)) continue;
    }
    imports.push((statement.moduleSpecifier as ts.StringLiteral).text);
  }
  return { imports, client: directives.has("use client"), server: directives.has("use server") };
}

const graph = new Map(files.map((file) => [file, parse(file)]));
const SERVER_ONLY = /^node:|^(crypto|fs|stream|zlib|child_process)$|^@vercel\/blob$|^(sharp|web-push)$/;
const PRISMA = path.normalize("src/lib/prisma.ts");

describe("paquet envoyé au navigateur", () => {
  it("aucun composant client n'atteint un module réservé au serveur", () => {
    const leaks = new Set<string>();
    for (const [root, info] of graph) {
      if (!info.client) continue;
      const seen = new Set<string>();
      const queue: string[][] = [[root]];
      while (queue.length > 0) {
        const chain = queue.shift()!;
        const file = chain[chain.length - 1];
        const current = graph.get(file);
        // Une action serveur n'est pas embarquée : le navigateur n'en reçoit que la référence.
        if (seen.has(file) || !current || (current.server && file !== root)) continue;
        seen.add(file);
        if (file === PRISMA) leaks.add(chain.join(" > "));
        for (const specifier of current.imports) {
          if (SERVER_ONLY.test(specifier)) leaks.add(`${chain.join(" > ")} > ${specifier}`);
          const next = resolve(file, specifier);
          if (next) queue.push([...chain, next]);
        }
      }
    }
    expect([...leaks]).toEqual([]);
  });
});
