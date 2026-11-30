import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** S08 (docs/SECURITE.md) : la CI audite les dépendances de production et échoue sur une vulnérabilité haute ou critique. */
describe("CI : npm audit", () => {
  it("le job lint lance npm audit sur les dépendances de production, seuil high", () => {
    const ci = readFileSync(".github/workflows/ci.yml", "utf8");
    const lint = ci.slice(ci.indexOf("\n  lint:"), ci.indexOf("\n  build:"));
    expect(lint).toMatch(/run: npm audit --omit=dev --audit-level=high\b/);
  });
});
