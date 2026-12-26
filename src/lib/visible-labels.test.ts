import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { badgeLabel, groupAchievementLabel } from "./visible-labels";

/**
 * A16 — les libellés anglais visibles sur l'accueil sont traduits à
 * l'affichage. Les clés techniques (`GroupAchievement.key`, `Badge.name`)
 * restent celles du schéma et des lignes déjà seedées.
 */
describe("libellés affichés (A16)", () => {
  it("traduit les trophées de groupe anglicismes, sans toucher à la clé", () => {
    expect(groupAchievementLabel({ key: "squad", name: "Squad" })).toBe("Escouade");
    expect(groupAchievementLabel({ key: "century", name: "Century" })).toBe("Centenaire");
    expect(groupAchievementLabel({ key: "full-house", name: "Full House" })).toBe("Tout le groupe");
  });

  it("laisse tel quel un trophée déjà en français ou inconnu", () => {
    expect(groupAchievementLabel({ key: "legendaire", name: "Légendaire" })).toBe("Légendaire");
    expect(groupAchievementLabel({ key: "trophee-futur", name: "Nouveau" })).toBe("Nouveau");
  });

  it("traduit le badge « Community leader », conserve les autres noms", () => {
    expect(badgeLabel("Community leader")).toBe("Pilier de la communauté");
    expect(badgeLabel("Meneur")).toBe("Meneur");
    expect(badgeLabel("Badge inconnu")).toBe("Badge inconnu");
  });

  it("traduit les six badges restés en anglais (A16, constat du 03/12/2026)", () => {
    expect(badgeLabel("First Blood")).toBe("Première soirée");
    expect(badgeLabel("GOAT")).toBe("Légende");
    expect(badgeLabel("Challenger")).toBe("As des défis");
    expect(badgeLabel("High Roller")).toBe("Gros parieur");
    expect(badgeLabel("All In")).toBe("Tapis");
    expect(badgeLabel("Star")).toBe("Étoile");
  });

  it("le badge des 100 soirées s’affiche « Immortel », celui des 50 reste « Légende », la clé en base ne change pas", () => {
    expect(badgeLabel("LÉGENDE")).toBe("Immortel");
    expect(badgeLabel("GOAT")).toBe("Légende");
    // Renommer la clé ferait recréer un badge par le seed, et le premier ne serait plus lié à la règle.
    expect(readFileSync("src/lib/seed-badges.ts", "utf8")).toContain('name: "LÉGENDE"');
  });

  it("ne touche jamais aux grades The Tower (thème Tower of God, volontairement en anglais)", () => {
    for (const grade of ["Ranker", "High Ranker", "Irregular", "Régulars"]) expect(badgeLabel(grade)).toBe(grade);
  });

  it("la vitrine et la grille de badges (profil et pote) passent par badgeLabel", () => {
    expect(readFileSync("src/app/profil/personnalisation/page.tsx", "utf8")).toContain("badgeLabel(badge.name)");
    expect(readFileSync("src/components/ProfileCosmetics.tsx", "utf8")).toContain("badgeLabel(badge.name)");
    // A16 restant : « Community leader » s'affichait encore en anglais dans la grille « Mes badges »
    // et dans les badges d'un pote — les deux écrans passent maintenant par la même table.
    expect(readFileSync("src/app/profil/badges/page.tsx", "utf8")).toContain("badgeLabel(badge.name)");
    expect(readFileSync("src/app/potes/[id]/badges/page.tsx", "utf8")).toContain("badgeLabel(badge.name)");
    // A16 : la grille elle-même traduit, donc un futur écran qui l'alimente sans table ne réaffiche pas l'anglais.
    expect(readFileSync("src/components/BadgeGrid.tsx", "utf8")).toContain("badgeLabel(badge.name)");
  });
});
