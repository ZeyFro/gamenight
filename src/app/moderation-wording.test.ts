import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** #1191 : le renommage « équipe » → « famille » (familles de joueurs) ne concerne ni le staff du serveur, ni des camps tirés au hasard. */
const read = (path: string) => readFileSync(path, "utf8");

describe("vocabulaire : le staff est une équipe, pas une famille", () => {
  it.each([
    ["src/app/confidentialite/page.tsx", "par l’équipe de modération"],
    ["src/app/profil/compte/page.tsx", "à l’équipe d’administration du serveur"],
    ["src/components/tower/TowerChallengeAppealForm.tsx", "à l’équipe de modération"],
    ["src/app/guide/page.tsx", "configurable par l’équipe d’administration"],
    ["src/app/admin/tower-appeals/page.tsx", "signalées à l’équipe de modération"],
  ])("%s", (path, expected) => {
    expect(read(path)).toContain(expected);
    expect(read(path)).not.toMatch(/famille (de modération|d’administration)|(signalées?|par) (à )?la famille/);
  });

  it("roulette instantanée : des camps, sans lien avec les familles du serveur", () => {
    const source = read("src/components/roulette/RouletteWizard.tsx");
    expect(source).toContain("Tirage des camps");
    expect(source).not.toMatch(/Tirage des familles|Famille \{index|Nombre de familles|Tirer les familles/);
  });
});
