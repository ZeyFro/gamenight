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
  const viewer = await readProxyViewer();
  if (!viewer) return false;
  return isAdminUser(viewer, await getEffectiveAdminDiscordIds());
}

/** Session relue en lecture seule pour le proxy, reconnexion forcée comprise. */
async function readProxyViewer() {
  // Le proxy charge Auth.js à la demande. Les gardes existantes passent par getCurrentUser.
  const { auth } = await import("@/auth");
  const session = await auth();
  const discordId = session?.user?.discordId;
  if (!discordId) return null;
  const user = await prisma.user.findUnique({
    where: { discordId },
    select: { id: true, discordId: true, role: true, forceReloginAt: true },
  });
  if (!user) return null;
  return shouldForceRelogin(user.forceReloginAt, session.user.sessionCreatedAt) ? null : user;
}

/**
 * Les deux pages de modération de la Tour ne sont pas réservées aux administrateurs de
 * l'application (#1216) : le propriétaire et les administrateurs d'un serveur les traitent,
 * et l'arbitre indépendant est seul à pouvoir trancher ses dossiers. Filtre grossier avant
 * rendu ; la page et chaque action revérifient le rôle dans la communauté active.
 */
export async function hasTowerModerationAccess(pathname: string): Promise<boolean> {
  const appeals = pathname === "/admin/tower-appeals";
  if (!appeals && pathname !== "/admin/tower-propositions") return false;
  const viewer = await readProxyViewer();
  if (!viewer) return false;
  return Boolean(await prisma.user.findFirst({
    where: {
      id: viewer.id,
      OR: [
        { memberships: { some: { status: "ACTIVE", role: { in: ["OWNER", "ADMIN"] } } } },
        ...(appeals ? [{ towerChallengeAppealsArbitrated: { some: {} } }] : []),
      ],
    },
    select: { id: true },
  }));
}
