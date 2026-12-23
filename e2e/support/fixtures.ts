import { test as base, expect } from "@playwright/test";
import { loginAs, type RecetteUser } from "./auth";

export { expect };

export const BASE = process.env.RECETTE_BASE_URL ?? "http://127.0.0.1:3100";

/**
 * `test` de la recette : `login(who)` pose la session Auth.js signée de
 * l'utilisateur de test avant la première navigation. Aucun OAuth, aucun
 * compte Discord réel, aucun secret de Production.
 */
export const test = base.extend<{ login: (who: RecetteUser) => Promise<void> }>({
  login: async ({ context }, provideFixture) => {
    await provideFixture(async (who: RecetteUser) => {
      await loginAs(context, who, BASE);
    });
  },
});
