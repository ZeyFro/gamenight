import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { summarizeServerErrors } from "./error-log";

/**
 * Compteurs d'administration : ne jamais confondre le nombre de LIGNES (une par type d'erreur, empreinte) avec la somme des
 * occurrences. Sur la Production, « 212 » à côté d'une liste de 25 lignes est exactement cet écart : la page doit nommer les deux.
 */
describe("compteurs d'administration — groupes et occurrences", () => {
  it("sépare les groupes affichés des occurrences cumulées (212 pour 3 lignes)", () => {
    expect(summarizeServerErrors([{ count: 200 }, { count: 10 }, { count: 2 }])).toEqual({ groups: 3, occurrences: 212 });
  });

  it("reste à zéro sans aucune ligne", () => {
    expect(summarizeServerErrors([])).toEqual({ groups: 0, occurrences: 0 });
  });

  it("/admin/erreurs affiche les deux nombres et la limite de la liste", () => {
    // JSX reflue le texte : on normalise les espaces avant de chercher une phrase.
    const page = readFileSync("src/app/admin/erreurs/page.tsx", "utf8").replace(/\s+/g, " ");
    expect(page).toContain("summary.groups");
    expect(page).toContain("summary.occurrences");
    expect(page).toContain("100 groupes les plus récents");
    // État vide : pas de « 0 groupe pour 0 occurrence », une phrase dédiée à la place.
    expect(page).toContain("Aucune erreur enregistrée sur les");
  });

  it("/admin/tableau-de-bord dit que le chiffre est un total et que la liste est limitée", () => {
    const page = readFileSync("src/app/admin/tableau-de-bord/page.tsx", "utf8");
    expect(page).toContain("Échecs d’envoi Discord (total)");
    expect(page).toContain("liste limitée à {DASHBOARD_FAILED_LIMIT}");
  });
});
