import { expect, test } from "./support/fixtures";

/**
 * Exigences : The Tower (C095/C099/C100 côté cahier), centre de notifications
 * (C085/D09), et cas limites d'URL. Vérifie le rendu serveur réel, sans
 * prétendre à une preuve Discord ou Production.
 */
test.describe("The Tower et notifications", () => {
  test("The Tower s'ouvre", async ({ page, login }) => {
    await login("admin");
    await page.goto("/tower");
    await expect(page.locator("main").last()).toContainText("The Tower");
  });

  test("le classement s'ouvre", async ({ page, login }) => {
    await login("member");
    await page.goto("/classement");
    await expect(page.locator("main").last()).toBeVisible();
  });

  test("le centre de notifications s'ouvre", async ({ page, login }) => {
    await login("member");
    await page.goto("/notifications");
    await expect(page.locator("main").last()).toContainText(/notification/i);
  });

  test("les projets s'ouvrent", async ({ page, login }) => {
    await login("member");
    await page.goto("/projets");
    await expect(page.locator("main").last()).toContainText("Projets");
  });

  test("les tournois s'ouvrent", async ({ page, login }) => {
    await login("member");
    await page.goto("/tournois");
    await expect(page.locator("main").last()).toContainText(/tournois/i);
  });

  test("une URL inconnue rend un 404", async ({ page }) => {
    const response = await page.goto("/cette-page-nexiste-pas");
    expect(response?.status()).toBe(404);
  });

  test("aucune erreur serveur sur les pages protégées", async ({ page, login }) => {
    await login("admin");
    const errors: string[] = [];
    page.on("response", (response) => {
      if (response.status() >= 500) errors.push(`${response.status()} ${response.url()}`);
    });
    for (const route of ["/sessions", "/equipes", "/projets", "/tournois", "/tower", "/notifications"]) {
      await page.goto(route);
      await expect(page.locator("main").last()).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
});
