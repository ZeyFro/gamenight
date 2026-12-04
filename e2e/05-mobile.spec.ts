import { expect, test } from "./support/fixtures";

/**
 * Exigence : interface mobile (le cahier est « mobile d'abord »).
 * Vérifie l'absence de débordement horizontal sur les écrans principaux et
 * l'accès aux pages dans le projet `mobile` (iPhone 13).
 */
test.describe("interface mobile", () => {
  test.skip(({ isMobile }) => !isMobile, "Exécuté seulement dans le projet mobile");

  for (const route of ["/", "/sessions", "/equipes", "/tower", "/potes", "/profil", "/tournois"]) {
    test(`pas de débordement horizontal sur ${route}`, async ({ page, login }) => {
      await login("admin");
      await page.goto(route);
      await expect(page.locator("main").last()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(2);
    });
  }
});
