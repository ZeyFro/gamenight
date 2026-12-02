import { expect, test } from "./support/fixtures";

/**
 * Exigence : équipes et candidatures (C109/C113 côté cahier, `joinCommunityTeam`).
 * Parcours complet réel : rejoindre une équipe qui recrute, puis la quitter.
 * Aucune donnée de Production, aucune notification Discord.
 */
test.describe("équipes", () => {
  test("un membre rejoint puis quitte une équipe qui recrute", async ({ page, login }) => {
    await login("pote");
    await page.goto("/equipes");

    const card = page.locator("main").last();
    await expect(card).toContainText("Les Recrues de Recette");

    await page.getByRole("button", { name: "Rejoindre l’équipe" }).first().click();
    await expect(page.getByRole("button", { name: "Quitter l’équipe" }).first()).toBeVisible();

    await page.getByRole("button", { name: "Quitter l’équipe" }).first().click();
    // Le départ renvoie sur la liste avec un bandeau de confirmation : on
    // recharge pour lire l'état réellement enregistré, pas le rendu en cache.
    // Le capitaine reste membre, donc l'équipe survit au départ de Pote.
    await page.goto("/equipes");
    await expect(page.locator("main").last()).toContainText("Membres (1)");
    await expect(page.getByRole("button", { name: "Quitter l’équipe" })).toHaveCount(0);
  });
});
