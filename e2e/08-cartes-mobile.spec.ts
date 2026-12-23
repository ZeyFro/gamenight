import type { Page } from "@playwright/test";
import { CARD_GAME } from "./support/cartes-catalogue.mjs";
import { buyBooster, expect, test, whenInteractive } from "./support/cartes";

/** Écrans des cartes et des missions à 390 px (projet `mobile`). Le parcours complet est dans `07-cartes-missions.spec.ts`. */
async function expectNoSideScroll(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
}

test("les écrans tiennent dans 390 px et l'ouverture aboutit", async ({ page, cardsMember }) => {
  test.setTimeout(90_000);
  expect(page.viewportSize()?.width).toBe(390);

  await page.goto("/cartes");
  await buyBooster(page, 350);
  await expectNoSideScroll(page);

  await (await whenInteractive(page.getByRole("button", { name: "Ouvrir un booster" }))).tap();
  const opening = page.getByRole("dialog", { name: "Ouverture du booster" });
  await opening.getByRole("button", { name: "Passer" }).tap();
  await expect(opening.getByRole("button", { name: /^Carte \d sur 5/ })).toHaveCount(5);
  await expect(opening.getByRole("button", { name: "Terminer" })).toBeInViewport({ ratio: 1 });
  await expectNoSideScroll(page);
  await opening.getByRole("button", { name: "Terminer" }).tap();
  await expect(opening).toHaveCount(0);
  expect(await cardsMember.state()).toMatchObject({ boosters: 0, openings: 1 });

  for (const [path, title] of [
    ["/cartes/album", "Album"], [`/cartes/album/${CARD_GAME.key}`, CARD_GAME.name], ["/cartes/atelier", "Atelier"], ["/missions", "Missions"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    await expectNoSideScroll(page);
  }
});
