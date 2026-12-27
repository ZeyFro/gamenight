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

    await page.getByRole("button", { name: "Rejoindre la famille" }).first().click();
    await expect(page.getByRole("button", { name: "Quitter la famille" }).first()).toBeVisible();

    // #1237 : le délai de 7 jours est annoncé avant le départ ; « Annuler » garde la personne dans la famille.
    await page.getByRole("button", { name: "Quitter la famille" }).first().click();
    const warning = page.getByRole("alert").filter({ hasText: "que dans 7 jours" });
    await expect(warning).toBeVisible();
    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(warning).toHaveCount(0);
    await expect(page).toHaveURL(/\/equipes(\?result=joined)?$/);
    await page.getByRole("button", { name: "Quitter la famille" }).first().click();
    await page.getByRole("button", { name: "Confirmer", exact: true }).click();
    // La redirection porte le résultat de l'action : c'est la preuve que le
    // serveur a traité le départ (et non un simple rendu local). Attendre cette
    // navigation avant de recharger, sinon l'action en cours est interrompue.
    await expect(page).toHaveURL(/\/equipes\?result=left/);

    // On recharge ensuite pour lire l'état réellement enregistré.
    await page.goto("/equipes");
    await expect(page.locator("main").last()).toContainText("Membres (1)");
    await expect(page.locator("main").last()).not.toContainText("Pote Recette");
    await expect(page.getByRole("button", { name: "Quitter la famille" })).toHaveCount(0);
  });
});
