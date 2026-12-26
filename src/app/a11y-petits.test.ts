// Lot 6 : défauts relevés au navigateur (axe, largeur 390 px) sur des pages précises.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = (route: string) => readFileSync(`src/app/${route}/page.tsx`, "utf8");

describe("accessibilité des pages", () => {
  it("calendrier : un lien dans une phrase est souligné, la couleur seule ne suffit pas", () => {
    expect(page("calendrier")).toMatch(/href="\/disponibilites" className="[^"]*(?<![:-])\bunderline\b/);
  });

  it("disponibilités : les jours suivent le titre de page sans sauter de niveau", () => {
    expect(page("disponibilites")).not.toMatch(/<h3[^>]*>\{label\}/);
  });

  it("confidentialité : chaque tableau défile dans sa zone, atteignable au clavier", () => {
    const source = page("confidentialite");
    expect(source.match(/<Defilant nom=/g)).toHaveLength(source.match(/<table>/g)!.length);
    expect(source).toContain("tabIndex={0}");
  });

  it("journal : la zone qui défile est atteignable au clavier", () => {
    expect(page("admin/journal")).toMatch(/className="overflow-x-auto"[^>]*tabIndex=\{0\}/);
  });

  it("santé : un long nom d'interrupteur ne pousse pas la page", () => {
    expect(page("admin/sante")).toMatch(/<code className="[^"]*break-all/);
  });
});
