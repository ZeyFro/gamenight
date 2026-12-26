import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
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

  it("« Créer une soirée » ouvre le formulaire de création, « Voir les soirées » la liste", () => {
    const html = renderToStaticMarkup(<BienDemarrerPage />);
    const links = [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g)].map((m) => ({ href: m[1], label: m[2] }));
    const create = links.find((l) => l.label === "Créer une soirée");
    const list = links.find((l) => l.label === "Voir les soirées");
    expect(create?.href).toBe("/sessions#nouvelle-soiree");
    expect(list?.href).toBe("/sessions");
    expect(create?.href).not.toBe(list?.href);
  });

  it("l'ancre visée existe dans le formulaire de création", () => {
    const source = readFileSync("src/components/sessions/SessionCreateFields.tsx", "utf8");
    expect(source).toContain('id="nouvelle-soiree"');
  });

  it("reprend les commandes Discord utiles cohérentes avec /aide", () => {
    const html = renderToStaticMarkup(<BienDemarrerPage />);
    expect(html).toContain("/aide");
    expect(html).toContain("/profil");
    expect(html).toContain("/soiree");
  });

  it("une fonction récente n'a son étape que si elle est allumée", () => {
    expect(renderToStaticMarkup(<BienDemarrerPage />)).not.toContain("assistant");
    vi.stubEnv("ASSISTANT_ENABLED", "true");
    vi.stubEnv("TCG_ENABLED", "true");
    const html = renderToStaticMarkup(<BienDemarrerPage />);
    vi.unstubAllEnvs();
    expect(html).toContain("href=\"/assistant\"");
    expect(html).toContain("href=\"/cartes\"");
  });
});
