import { expect, test } from "./support/fixtures";

/**
 * Exigences : authentification, redirection des visiteurs, accès admin et
 * refus des non-admins (docs/ETAT.md — S02/S04 pour le refus, A05 pour la
 * garde admin). Aucune preuve Production n'est revendiquée ici.
 */
test.describe("authentification et autorisations", () => {
  for (const route of ["/sessions", "/potes", "/equipes", "/notifications"]) {
    test(`visiteur non connecté redirigé depuis ${route}`, async ({ page }) => {
      const response = await page.goto(route);
      expect(response?.status() ?? 0).toBeLessThan(500);
      await expect(page).toHaveURL(/\/$/);
    });
  }

  test("visiteur non connecté : l'administration répond 404", async ({ page }) => {
    // Le proxy refuse /admin aux non-admins sans révéler la route (404, pas 403).
    const response = await page.goto("/admin");
    expect(response?.status()).toBe(404);
    await expect(page.locator("body")).not.toContainText("Administration GameNight");
  });

  test("une session signée ouvre les soirées", async ({ page, login }) => {
    await login("admin");
    await page.goto("/sessions");
    await expect(page.locator("main")).toContainText("Soirées");
    await expect(page).not.toHaveURL(/\/$/);
  });

  test("un membre non admin n'atteint pas l'administration", async ({ page, login }) => {
    await login("member");
    await page.goto("/admin");
    await expect(page).not.toHaveURL(/\/admin/);
    await expect(page.locator("body")).not.toContainText("Administration GameNight");
  });

  test("un admin atteint l'administration", async ({ page, login }) => {
    await login("admin");
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin/);
    await expect(page.locator("main")).toBeVisible();
  });

  test("le membre voit les équipes de sa communauté", async ({ page, login }) => {
    await login("member");
    await page.goto("/equipes");
    await expect(page.locator("main")).toContainText("Équipes et aventures");
    await expect(page.locator("main")).toContainText("Les Recrues de Recette");
  });

  test("un membre d'un autre serveur ne voit pas ces équipes (isolation)", async ({ page, login }) => {
    await login("outsider");
    await page.goto("/equipes");
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("main")).not.toContainText("Les Recrues de Recette");
  });
});
