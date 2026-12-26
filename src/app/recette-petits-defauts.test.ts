import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** #1227 : petits défauts de mise en page relevés en recette (mesurés dans Chromium, gardés ici sur le code). */
const read = (file: string) => readFileSync(path.join(__dirname, file), "utf8");

describe("petits défauts de recette", () => {
  it("les champs peuvent rétrécir dans leur carte (320, 768 et 1440 px)", () => {
    for (const file of ["projets/page.tsx", "equipes/gestion/page.tsx"]) {
      const source = read(file);
      expect(source).not.toMatch(/\bgrid gap-/);
      const champs = file === "projets/page.tsx" ? /<(?:input|textarea) [^>]*?className="([^"]*)"/g : /<select [^>]*?className="([^"]*)"/g;
      const classes = [...source.matchAll(champs)].map((match) => match[1]);
      expect(classes.length).toBeGreaterThan(0);
      for (const value of classes) expect(value).toContain("min-w-0");
    }
    expect(read("../components/AjouterJeuForm.tsx")).toContain("min-w-0 flex-1");
  });

  it.each(["expressions", "cimetiere"])("la page Lore « %s » a un titre de niveau 1", (page) => {
    expect(read(`profil/lore/${page}/page.tsx`)).toContain("<h1");
  });
});
