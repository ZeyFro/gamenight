// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { installTranslationGuard } from "@/components/TranslationGuard";

/**
 * C095 (décision de Maxime du 30/11/2026) : pas de traduction intégrée, la traduction se fait avec le bouton du
 * navigateur. Le site doit donc rester debout quand Google Traduction déplace les nœuds de texte : React jette
 * « The node to be removed is not a child of this node » au premier changement d'état et la page se fige.
 */
function SimulateurDeTraduction() {
  const [parties, setParties] = useState(0);
  return (
    <div>
      <p>{parties === 0 ? "Aucune partie jouée" : `${parties} partie jouée`}</p>
      <button type="button" onClick={() => setParties((n) => n + 1)}>
        Ajouter
      </button>
    </div>
  );
}

/** Reproduit Google Traduction : le nœud de texte est déplacé dans un <font> que l'extension possède. */
function traduirePage(element: Element) {
  const textNode = element.firstChild;
  if (!textNode) throw new Error("Texte introuvable");
  const font = document.createElement("font");
  element.replaceChild(font, textNode);
  font.appendChild(textNode);
}

describe("C095 : traduction par le navigateur", () => {
  it("ne plante plus quand Google Traduction a déplacé un nœud de texte", () => {
    const { container, unmount } = render(<SimulateurDeTraduction />);
    const paragraphe = container.querySelector("p")!;
    traduirePage(paragraphe);

    // Sans le garde, cette mutation jette et laisse la page figée.
    installTranslationGuard();
    expect(() => unmount()).not.toThrow();
  });

  it("garde les mutations normales : un nœud bien en place est retiré", () => {
    const parent = document.createElement("div");
    const enfant = document.createElement("span");
    parent.appendChild(enfant);
    installTranslationGuard(parent);
    expect(parent.removeChild(enfant)).toBe(enfant);
    expect(parent.childNodes).toHaveLength(0);
  });

  it("ignore un nœud déplacé au lieu de jeter", () => {
    const parent = document.createElement("div");
    const ailleurs = document.createElement("div");
    const enfant = document.createElement("span");
    ailleurs.appendChild(enfant);
    installTranslationGuard(parent);
    expect(() => parent.removeChild(enfant)).not.toThrow();
    expect(parent.childNodes).toHaveLength(0);
  });

  it("le garde est idempotent : une seule couche, jamais deux", () => {
    // Cible isolée pour ne pas dépendre du fait que Node.prototype est déjà protégé par les tests précédents.
    const cible = {
      removeChild: () => undefined,
      insertBefore: () => undefined,
      replaceChild: () => undefined,
    } as unknown as Node;
    expect(installTranslationGuard(cible)).toBe(true);
    expect(installTranslationGuard(cible)).toBe(false);
  });

  it("le layout déclare html lang=\"fr\" et monte le garde, sans translate=\"no\" inutile", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toContain('lang="fr"');
    expect(layout).toContain("<TranslationGuard />");
    expect(layout).not.toContain('translate="no"');

    const fichiers: string[] = [];
    const parcourir = (dossier: string) => {
      for (const entree of readdirSync(dossier, { withFileTypes: true })) {
        if (entree.isDirectory()) parcourir(join(dossier, entree.name));
        else if (entree.name.endsWith(".tsx") && !entree.name.includes(".test.")) fichiers.push(join(dossier, entree.name));
      }
    };
    parcourir("src");
    const interdits = fichiers.filter((fichier) => readFileSync(fichier, "utf8").includes('translate="no"'));
    expect(interdits).toEqual([]);
  });

  it("l'écran reste utilisable après la traduction simulée", () => {
    render(<SimulateurDeTraduction />);
    expect(screen.getByText("Aucune partie jouée")).toBeTruthy();
  });
});
