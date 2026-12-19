import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";

/**
 * Bug F5 (lot 1) : « quand on change d'onglet du menu et que la page met du
 * temps à charger, la navigation reste bloquée ; il faut faire F5 ».
 *
 * Ici le serveur est artificiellement lent : toute requête de NAVIGATION
 * client (RSC, hors préchargement) attend SLOW_MS avant d'être transmise.
 * Pour chaque entrée du menu à 5 entrées et chaque onglet de section :
 *  1. un indicateur de chargement est visible rapidement (adresse déjà changée
 *     avec le squelette `loading.tsx`, ou anneau d'attente du lien) ;
 *  2. la page finit par s'afficher, SANS rechargement du document (un témoin
 *     posé dans `window` survit : aucun F5, aucun `location.reload`).
 *
 * Nature : navigateur réel, données de recette isolées. Aucun Discord.
 */
const SLOW_MS = 3_000;
const INDICATOR = "[data-nav-pending], [role=status], .animate-spin, .animate-pulse";

async function slowNavigations(page: Page) {
  await page.route(
    (url) => url.searchParams.has("_rsc"),
    async (route) => {
      // Le préchargement (squelette) reste rapide ; la page réelle est lente.
      if (route.request().headers()["next-router-prefetch"]) return route.continue();
      await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
      return route.continue();
    },
  );
}

async function openApp(page: Page) {
  await page.goto("/");
  await expect(page.locator("main").last()).toBeVisible();
  // Laisse les squelettes du menu se précharger, comme pour un vrai visiteur.
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => { (window as unknown as { __noReload: boolean }).__noReload = true; });
}

async function expectNoReload(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload), "le document a été rechargé (F5 implicite)").toBe(true);
}

async function goThrough(page: Page, click: () => Promise<void>, path: string) {
  await click();
  // 1. Retour visible bien avant la fin du délai serveur.
  await expect(page.locator(INDICATOR).first(), "aucun indicateur de chargement pendant l'attente").toBeVisible({ timeout: SLOW_MS - 1_000 });
  // 2. La page cible s'affiche seule, sans F5.
  await expect(page).toHaveURL(new RegExp(`${path === "/" ? "/$" : `${path}$`}`), { timeout: SLOW_MS + 15_000 });
  await expect(page.locator(".animate-spin, [data-nav-pending]")).toHaveCount(0, { timeout: SLOW_MS + 15_000 });
  await expect(page.locator("main").last()).not.toBeEmpty();
  await expectNoReload(page);
}

const MENU: { name: string; path: string }[] = [
  { name: "Soirées", path: "/sessions" },
  { name: "Jeux", path: "/bibliotheque" },
  { name: "Tower", path: "/tower" },
  { name: "Moi", path: "/profil" },
  { name: "Ce soir", path: "/" },
];

const SECTION_TABS: { start: string; tabs: { name: string; path: string }[] }[] = [
  { start: "/sessions", tabs: [{ name: "Calendrier", path: "/calendrier" }, { name: "Roulette", path: "/roulette" }, { name: "Tournois", path: "/tournois" }, { name: "Soirées", path: "/sessions" }] },
  { start: "/tower", tabs: [{ name: "Classement", path: "/classement" }, { name: "Saisons", path: "/saisons" }, { name: "Ascension", path: "/ascension" }, { name: "Défis", path: "/tower" }] },
  { start: "/profil", tabs: [{ name: "Potes", path: "/potes" }, { name: "Familles", path: "/equipes" }, { name: "Notifications", path: "/notifications" }, { name: "Profil", path: "/profil" }] },
];

for (const [label, viewport] of [
  ["bureau (menu latéral)", { width: 1280, height: 800 }],
  ["mobile (barre basse)", { width: 390, height: 844 }],
] as const) {
  test.describe(`navigation lente, ${label}`, () => {
    test.use({ viewport });

    test("les 5 entrées du menu s'affichent sans F5 avec un indicateur", async ({ page, login }) => {
      test.setTimeout(120_000);
      await login("member");
      await openApp(page);
      await slowNavigations(page);
      const menu = page.locator('nav[aria-label="Navigation principale"]:visible').first();
      for (const { name, path } of MENU) {
        await goThrough(page, () => menu.getByRole("link", { name: new RegExp(`^${name}`) }).first().click(), path);
      }
    });

    test("les onglets de section (Soirées, Tower, Moi) s'affichent sans F5", async ({ page, login }) => {
      test.setTimeout(180_000);
      await login("member");
      await openApp(page);
      for (const { start, tabs } of SECTION_TABS) {
        await page.goto(start);
        await page.waitForLoadState("networkidle");
        await page.evaluate(() => { (window as unknown as { __noReload: boolean }).__noReload = true; });
        await slowNavigations(page);
        const bar = page.getByRole("navigation", { name: /^Onglets/ });
        for (const { name, path } of tabs) {
          await goThrough(page, () => bar.getByRole("link", { name, exact: true }).click(), path);
        }
      }
    });

    test("un clic en rafale sur plusieurs entrées finit sur la dernière, sans F5", async ({ page, login }) => {
      test.setTimeout(60_000);
      await login("member");
      await openApp(page);
      await slowNavigations(page);
      const menu = page.locator('nav[aria-label="Navigation principale"]:visible').first();
      await menu.getByRole("link", { name: /^Soirées/ }).first().click();
      await page.waitForTimeout(250);
      await menu.getByRole("link", { name: /^Jeux/ }).first().click();
      await page.waitForTimeout(250);
      await menu.getByRole("link", { name: /^Tower/ }).first().click();
      await expect(page).toHaveURL(/\/tower$/, { timeout: SLOW_MS + 15_000 });
      await expect(page.locator("main").last()).toContainText("The Tower", { timeout: SLOW_MS + 15_000 });
      await expectNoReload(page);
    });

    test("transition de page : clics pendant l'animation, retour/avance et mouvement réduit ne figent rien", async ({ page, login }) => {
      test.setTimeout(90_000);
      await login("member");
      await openApp(page);
      await slowNavigations(page);
      const menu = page.locator('nav[aria-label="Navigation principale"]:visible').first();
      // Clics toutes les 100 ms : la sortie du fondu (PageTransition, 150 ms) est interrompue par la navigation suivante.
      for (const name of ["Soirées", "Jeux", "Tower", "Moi", "Ce soir", "Tower"]) {
        await menu.getByRole("link", { name: new RegExp(`^${name}`) }).first().click();
        await page.waitForTimeout(100);
      }
      await expect(page).toHaveURL(/\/tower$/, { timeout: SLOW_MS + 15_000 });
      await expect(page.locator("main").last()).toContainText("The Tower", { timeout: SLOW_MS + 15_000 });
      // Retour puis avance pendant une navigation lente.
      await page.goBack();
      await menu.getByRole("link", { name: /^Jeux/ }).first().click();
      await page.waitForTimeout(100);
      await page.goBack();
      await page.goForward();
      await expect(page).toHaveURL(/\/bibliotheque$/, { timeout: SLOW_MS + 15_000 });
      await expect(page.locator("main").last()).toContainText("bibliothèque", { timeout: SLOW_MS + 15_000 });
      // Le conteneur de transition ne reste pas translucide.
      expect(await page.evaluate(() => getComputedStyle(document.querySelector("main > div:last-child") as Element).opacity)).toBe("1");
      // Mouvement réduit : la navigation aboutit aussi.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await menu.getByRole("link", { name: /^Tower/ }).first().click();
      await expect(page).toHaveURL(/\/tower$/, { timeout: SLOW_MS + 15_000 });
      await expect(page.locator("main").last()).toContainText("The Tower", { timeout: SLOW_MS + 15_000 });
      await expectNoReload(page);
    });
  });
}
