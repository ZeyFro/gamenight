import { expect, test } from "./support/fixtures";

/**
 * Exigences : création/modification/annulation/suppression (C053, C080, B03,
 * B04, B05) — la liste et le détail sont vérifiés dans le navigateur ; les
 * quatre mutations sont couvertes par les tests d'action et l'intégration
 * PostgreSQL (`session-lifecycle.delete.integration.test.ts`). Ce fichier ne
 * prétend pas remplacer la recette réelle Discord.
 */
test.describe("soirées", () => {
  test("la liste montre la soirée de test à venir", async ({ page, login }) => {
    await login("admin");
    await page.goto("/sessions");
    await expect(page.locator("main").last()).toContainText("[RECETTE] Soirée à voter");
  });

  test("le détail affiche la proposition de jeu", async ({ page, login }) => {
    await login("admin");
    await page.goto("/sessions/recette-session-vote");
    await expect(page.locator("main").last()).toContainText("[RECETTE] Soirée à voter");
    await expect(page.locator("main").last()).toContainText("Deep Rock Galactic");
  });

  test("une soirée inexistante rend un 404, pas une erreur serveur", async ({ page, login }) => {
    await login("admin");
    const response = await page.goto("/sessions/soiree-qui-nexiste-pas");
    // Le flux RSC répond 200 avant de streamer la page introuvable : on
    // vérifie le rendu 404, pas le code HTTP de l'enveloppe.
    expect(response?.status() ?? 0).toBeLessThan(500);
    await expect(page.locator("body")).toContainText("Cette page a rage quit");
  });

  test("un membre d'un autre serveur n'ouvre pas la soirée (isolation)", async ({ page, login }) => {
    await login("outsider");
    const response = await page.goto("/sessions/recette-session-vote");
    expect(response?.status() ?? 0).toBeLessThan(500);
    await expect(page.locator("body")).toContainText("Cette page a rage quit");
    await expect(page.locator("body")).not.toContainText("[RECETTE] Soirée à voter");
  });
});
