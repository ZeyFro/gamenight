import { encode } from "next-auth/jwt";
import type { BrowserContext } from "@playwright/test";

/**
 * Session Auth.js de test — aucun OAuth, aucun compte Discord réel.
 *
 * Le cookie est un JWT signé avec le `AUTH_SECRET` de l'environnement isolé,
 * exactement comme une session réelle. Il ne peut donc PAS fonctionner en
 * Production : le secret y est différent et n'est jamais dans le dépôt.
 *
 * Le token doit porter `sessionCreatedAt` : sans lui, `getCurrentUser` traite
 * la session comme antérieure à un éventuel `forceReloginAt` et refuse.
 */
export const RECETTE_USERS = {
  admin: "e2e-zeyfro",
  member: "e2e-melah",
  pote: "e2e-pote",
  outsider: "e2e-outsider",
} as const;

export type RecetteUser = keyof typeof RECETTE_USERS;

export async function loginAs(context: BrowserContext, who: RecetteUser, baseURL: string): Promise<void> {
  await loginWithDiscordId(context, RECETTE_USERS[who], baseURL, who);
}

/** Même session, pour un membre créé par un test. */
export async function loginWithDiscordId(context: BrowserContext, discordId: string, baseURL: string, name = discordId): Promise<void> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET manquant : la recette doit tourner dans son environnement isolé.");
  const token = await encode({
    secret,
    salt: "authjs.session-token",
    token: {
      sub: discordId,
      discordId,
      name,
      sessionCreatedAt: Date.now(),
      discordSyncedAt: Date.now(),
    },
  });
  await context.addCookies([
    {
      name: "authjs.session-token",
      value: token,
      url: baseURL,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}
