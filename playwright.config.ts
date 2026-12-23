import { defineConfig, devices } from "@playwright/test";

/**
 * Recette fonctionnelle navigateur — environnement 100 % isolé.
 *
 * - Aucune base de Production : `DATABASE_URL` doit pointer sur `127.0.0.1`
 *   (vérifié par `scripts/seed-recette.mjs`).
 * - Aucun OAuth réel : les sessions sont des cookies Auth.js signés avec le
 *   `AUTH_SECRET` de l'environnement de test (`e2e/support/auth.ts`).
 * - Aucun message Discord : `DISCORD_*` reste absent, les chemins d'envoi
 *   sont des no-op (comportement déjà couvert par les tests d'intégration).
 *
 * En CI : `npx playwright install --with-deps chromium` puis
 * `npm run recette:e2e`. En local sans navigateur installé, la suite est
 * listée compilée (`npx playwright test --list`) mais ne s'exécute pas.
 */
const PORT = Number(process.env.RECETTE_PORT ?? 3100);
const BASE_URL = process.env.RECETTE_BASE_URL ?? `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI
    ? [["list"], ["junit", { outputFile: "recette/junit.xml" }], ["html", { outputFolder: "recette/html", open: "never" }]]
    : [["list"]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "off",
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec\.ts/ },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], browserName: "chromium" },
      testMatch: /mobile\.spec\.ts/,
    },
  ],
  webServer: process.env.RECETTE_BASE_URL
    ? undefined
    : {
        command: `npm run build && npx next start -H 127.0.0.1 -p ${PORT}`,
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 420_000,
        env: {
          RECETTE_E2E: "true",
          // Cartes et missions : allumées seulement dans l'application lancée par la recette.
          TCG_ENABLED: "true",
          TCG_USAGES_ENABLED: "true",
          MISSIONS_ENABLED: "true",
        },
      },
});
