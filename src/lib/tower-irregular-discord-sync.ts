import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { listGuildRoles } from "@/lib/discord-rest";
import { isTowerIrregularGrantsEnabled } from "@/lib/tower-irregular-rules";

/**
 * Synchronisation du grade de PRESTIGE Irregular DEPUIS Discord (C008, relevé du 30/11/2026) : le staff donne
 * le rôle « Irregular » directement dans Discord, le site doit l'afficher. Sens unique Discord → site : aucune
 * écriture Discord. Appelée par le cron `booster-sync`, qui lit déjà chaque membre actif en REST
 * (`GET /guilds/{id}/members/{id}`, champ `roles`).
 *
 * Stockage sans migration, dans `TowerIrregularGrant` : une ligne issue de Discord a `grantedById` NULL (une
 * attribution manuelle porte toujours son auteur, conservé même à l'anonymisation de son compte). Règles :
 * - rôle présent : ligne absente ou révoquée → grade actif (source Discord), journal GRANTED sans acteur ;
 * - rôle absent : seule une ligne ACTIVE issue de Discord est révoquée (journal REVOKED sans acteur) ;
 * - une attribution manuelle active (`/admin/tower-irregular`) n'est jamais modifiée ni retirée.
 */
export const TOWER_IRREGULAR_ROLE_NAME = "Irregular";
const snowflake = /^[0-9]{16,20}$/;

export type TowerIrregularDiscordChange = "granted" | "revoked" | "unchanged";

/** Synchro active seulement avec la Tour et les grades Irregular allumés (table créée par leur migration). */
export function towerIrregularDiscordSyncEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TOWER_CHALLENGES_ENABLED === "true" && isTowerIrregularGrantsEnabled(env);
}

/** ID du rôle Discord Irregular (`TOWER_IRREGULAR_DISCORD_ROLE_ID`), `null` s'il est absent ou invalide. */
export function configuredTowerIrregularRoleId(env: NodeJS.ProcessEnv = process.env): string | null {
  const value = env.TOWER_IRREGULAR_DISCORD_ROLE_ID?.trim() ?? "";
  return snowflake.test(value) ? value : null;
}

/**
 * Rôle Irregular d'un serveur : la variable d'abord ; à défaut, le seul rôle non géré nommé exactement
 * « Irregular » (`GET /guilds/{id}/roles`, lecture seule). Aucun ou plusieurs rôles homonymes, ou erreur
 * Discord : `null`, et la synchro ne change rien pour ce serveur.
 */
export async function resolveTowerIrregularRoleId(guildId: string, deadline: Date): Promise<string | null> {
  const configured = configuredTowerIrregularRoleId();
  if (configured) return configured;
  const result = await listGuildRoles({ guildId, deadline });
  if (!result.ok) return null;
  const matches = result.data.roles.filter((role) => role.name === TOWER_IRREGULAR_ROLE_NAME && !role.managed);
  return matches.length === 1 ? matches[0].id : null;
}

/** Applique la dernière observation Discord d'un membre (`hasRole`) à son grade Irregular. */
export async function syncTowerIrregularFromDiscord(
  input: { communityId: string; userId: string; hasRole: boolean },
  now: Date = new Date()
): Promise<TowerIrregularDiscordChange> {
  if (!towerIrregularDiscordSyncEnabled()) return "unchanged";
  const { communityId, userId, hasRole } = input;
  return prisma.$transaction(async (tx) => {
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [communityId], includesDefault: false });
    const current = await scopedDb.towerIrregularGrant.findFirst({
      where: { communityId, userId },
      select: { revokedAt: true, grantedById: true },
    });
    const active = current !== null && current.revokedAt === null;
    if (hasRole) {
      if (active) return "unchanged";
      if (current) {
        await scopedDb.towerIrregularGrant.update({
          where: { communityId_userId: { communityId, userId } },
          data: { grantedById: null, grantedAt: now, revokedAt: null, revokedById: null },
        });
      } else {
        await scopedDb.towerIrregularGrant.create({ data: { communityId, userId, grantedById: null, grantedAt: now } });
      }
      await scopedDb.towerIrregularLog.create({ data: { communityId, userId, actorId: null, action: "GRANTED", createdAt: now } });
      return "granted";
    }
    // Rôle absent : seule une ligne active issue de Discord est retirée ; le manuel reste prioritaire.
    if (!active || current.grantedById !== null) return "unchanged";
    await scopedDb.towerIrregularGrant.update({
      where: { communityId_userId: { communityId, userId } },
      data: { revokedAt: now, revokedById: null },
    });
    await scopedDb.towerIrregularLog.create({ data: { communityId, userId, actorId: null, action: "REVOKED", createdAt: now } });
    return "revoked";
  }, { timeout: 5000, maxWait: 1000 });
}
