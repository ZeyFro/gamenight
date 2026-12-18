import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import BienDemarrerPage from "./page";

describe("page Bien démarrer", () => {
  it("affiche les quatre étapes avec leurs liens", () => {
    const html = renderToStaticMarkup(<BienDemarrerPage />);
    expect(html).toContain("Bien démarrer");
    expect(html).toContain("Compléter ton profil");
    expect(html).toContain("Remplir ta bibliothèque");
    expect(html).toContain("Rejoindre une soirée");
    expect(html).toContain("Créer une soirée");
    expect(html).toContain('href="/profil"');
    expect(html).toContain('href="/bibliotheque"');
    expect(html).toContain('href="/sessions"');
  });

  it("reprend les commandes Discord utiles cohérentes avec /aide", () => {
    const html = renderToStaticMarkup(<BienDemarrerPage />);
    expect(html).toContain("/aide");
    expect(html).toContain("/profil");
    expect(html).toContain("/soiree");
  });
});
