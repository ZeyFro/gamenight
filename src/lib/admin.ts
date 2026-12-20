import { getEffectiveAdminDiscordIds } from "@/lib/admin-revocation";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { shouldForceRelogin } from "@/lib/force-relogin";
import { isAdminUser } from "@/lib/admin-rules";

export { isAdminUser, parseAdminDiscordIds } from "@/lib/admin-rules";

/**
 * Accès admin (PR "Accès & secrets") — jusqu'ici `getCurrentUser()` suffisait
 * pour appeler n'importe quelle action/page d'administration (/admin) :
 * n'importe quel pote connecté pouvait supprimer un badge, désactiver un
 * message Discord, ou déclencher la reconnexion forcée globale. `requireAdmin`
 * remplace `getCurrentUser` à l'identique (même contrat `Promise<User | null>`,
 * même garde `if (!admin) redirect("/")` côté appelant) dans les 19
 * fonctions/pages listées dans la reconnaissance de cette PR.
 *
 * Deux mécanismes, l'un ne remplaçant jamais l'autre (logique de décision
 * dans `src/lib/admin-rules.ts`, testable sans dépendre de next-auth) :
 * - `ADMIN_DISCORD_IDS` (env, CSV de discordId) — bootstrap : garantit un
 *   accès admin dès le premier déploiement, avant même la première
 *   connexion, sans dépendre d'une ligne en base.
 * - `User.role` (base, `UserRole.ADMIN`) — modifiable ensuite sans
 *   redéploiement pour ajouter/retirer des admins.
 */
export async function requireAdmin(): Promise<User | null> {
  const user = await getCurrentUser({ allowPlatformAdminWithoutMembership: true });
  if (!user) return null;
  const adminIds = await getEffectiveAdminDiscordIds();
  return isAdminUser(user, adminIds) ? user : null;
}

/**
 * Même décision que `requireAdmin`, en LECTURE SEULE (S01) : sert à `src/proxy.ts`,
 * qui doit statuer avant l'envoi de la réponse. `getCurrentUser` écrit (série de
 * jours, badges, rattachement de communauté) : l'appeler aussi dans le proxy
 * doublerait ces écritures à chaque visite d'une page d'administration.
 * La page continue d'appeler `requireAdmin` : refus décidé deux fois.
 */
export async function hasAdminAccess(): Promise<boolean> {
  // Le proxy charge Auth.js à la demande. Les gardes existantes passent par getCurrentUser.
  const { auth } = await import("@/auth");
  const session = await auth();
  const discordId = session?.user?.discordId;
  if (!discordId) return false;
  const user = await prisma.user.findUnique({
    where: { discordId },
    select: { discordId: true, role: true, forceReloginAt: true },
  });
  if (!user) return false;
  if (shouldForceRelogin(user.forceReloginAt, session.user.sessionCreatedAt)) return false;
  return isAdminUser(user, await getEffectiveAdminDiscordIds());
}
