import { prisma } from "@/lib/prisma";
import { normalizeSensitiveOperation } from "@/lib/sensitive-operation-log";
import { parseAdminDiscordIds } from "@/lib/admin-rules";

/**
 * Révocation d'un administrateur de la plateforme.
 *
 * `ADMIN_DISCORD_IDS` (env) reste un filet anti-verrouillage, mais il ne survit PLUS à une révocation : la révocation écrit une ligne
 * `admin.revoke` (résultat `ok`, cible = discordId) dans le journal des opérations sensibles (table existante, conservée, aucune migration),
 * et tout discordId révoqué est retiré de l'ensemble effectif tant que `User.role` n'est pas remis à ADMIN en base (ré-octroi explicite).
 */
export const ADMIN_REVOKE_ACTION = "admin.revoke" as const;
const DISCORD_ID = /^\d{5,25}$/;

export type AdminRevocationClient = Pick<typeof prisma, "sensitiveOperationLog">;

/** discordId dont l'accès par la liste d'environnement a été révoqué. Lève si la base est indisponible (échec fermé côté appelant). */
export async function getRevokedAdminDiscordIds(db: AdminRevocationClient = prisma): Promise<Set<string>> {
  const rows = await db.sensitiveOperationLog.findMany({
    where: { action: ADMIN_REVOKE_ACTION, outcome: "ok", target: { not: null } },
    select: { target: true },
    distinct: ["target"],
  });
  return new Set(rows.flatMap((row) => (row.target ? [row.target] : [])));
}

/** `ADMIN_DISCORD_IDS` moins les comptes révoqués : seule source à passer à `isAdminUser`. */
export async function getEffectiveAdminDiscordIds(db: AdminRevocationClient = prisma): Promise<Set<string>> {
  const listed = parseAdminDiscordIds(process.env.ADMIN_DISCORD_IDS);
  if (listed.size === 0) return listed;
  const revoked = await getRevokedAdminDiscordIds(db);
  return new Set([...listed].filter((id) => !revoked.has(id)));
}

/** Identifiant de l'unique administrateur connu en base, `null` s'il y en a plusieurs ou aucun. */
export async function getSoleAdminId(): Promise<string | null> {
  const listed = [...(await getEffectiveAdminDiscordIds())];
  const admins = await prisma.user.findMany({ where: { OR: [{ role: "ADMIN" }, { discordId: { in: listed } }] }, select: { id: true }, take: 2 });
  return admins.length === 1 ? admins[0].id : null;
}

export type RevokeAdminCode = "ok" | "invalid" | "self" | "not_found";

/**
 * Retire le rôle en base, coupe les sessions existantes du compte (`forceReloginAt`, lu à chaque requête par `getCurrentUser` et
 * `hasAdminAccess`) et écrit le marqueur de révocation, dans UNE transaction. Un compte jamais connecté mais listé dans l'env est
 * révoqué aussi (marqueur seul).
 */
export async function revokeAdminAccess(actorId: string, discordIdRaw: unknown): Promise<RevokeAdminCode> {
  const discordId = typeof discordIdRaw === "string" ? discordIdRaw.trim() : "";
  if (!DISCORD_ID.test(discordId)) return "invalid";
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { discordId }, select: { id: true } });
    if (user?.id === actorId) return "self";
    if (user) await tx.user.update({ where: { id: user.id }, data: { role: "USER", forceReloginAt: new Date() } });
    await tx.sensitiveOperationLog.create({
      data: normalizeSensitiveOperation({ actorId, action: ADMIN_REVOKE_ACTION, outcome: "ok", target: discordId }),
    });
    return "ok" as const;
  });
}
