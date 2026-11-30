import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Audit visuel du 23/11/2026 (A16) : des mots anglais restaient visibles (« streak », « tierlist », « wishlist »).
 * Le vocabulaire affiché est désormais français ; les identifiants de code (types, colonnes Prisma, routes) restent
 * inchangés — ce test ne regarde que les textes rendus par les pages.
 */
const read = (path: string) => readFileSync(path, "utf8");

describe("(A16) aucun anglicisme visible dans les textes de l'interface", () => {
  it("l'accueil et sa version v2 parlent de « série », jamais de « streak »", () => {
    for (const path of ["src/app/page.tsx", "src/app/accueil-v2/page.tsx"]) {
      expect(read(path), path).not.toMatch(/streak actif/i);
      expect(read(path), path).toContain("Meilleure série en cours");
    }
  });

  it("le classement des jeux ne s'affiche plus sous le nom « tierlist » / « tier list »", () => {
    expect(read("src/app/tierlist/page.tsx")).not.toMatch(/title="Ma tier\s?list"/i);
    expect(read("src/app/tierlist/page.tsx")).toContain('title="Mon classement de jeux"');
    expect(read("src/app/profil/tierlist/page.tsx")).not.toMatch(/pageMetadata\("Ma tier list"\)/i);
    expect(read("src/app/profil/tierlist/page.tsx")).toContain('pageMetadata("Mon classement de jeux")');
  });

  it("la bibliothèque garde ses libellés français (« À acheter », « Classement des jeux »)", () => {
    const tabs = read("src/components/LibraryTabs.tsx");
    expect(tabs).toContain('label: "Classement des jeux"');
    expect(tabs).toContain('label: "🛒 À acheter"');
    expect(tabs).not.toMatch(/label: "(Tierlist|Wishlist)"/);
  });
});
