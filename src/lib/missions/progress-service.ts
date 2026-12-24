import { prisma } from "@/lib/prisma";
import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { statsCommunityIdForSession } from "@/lib/community-stats";
import { lockCommunityProgress } from "@/lib/member-stats";
import { sharesSteamActivity } from "@/lib/steam-privacy";
import { isTcgEnabled } from "@/lib/tcg/config";
import { EMPTY_MISSION_CONTEXT, getMissionType, MISSION_SCOPES } from "./catalog";
import { isMissionsEnabled } from "./config";
import { ensureMissionsForUser } from "./mission-service";
import { applyMissionProgress, missionPeriodKey } from "./rules";

/**
 * Progression des missions (R08, PR 4/4), alimentée par évènement : AUCUN nouveau tracking, les services hôtes signalent un
 * évènement déjà acté via `trackMissionProgress` (hooks.ts).
 *
 * - Sans effet tant que `MISSIONS_ENABLED` est éteint.
 * - Génération À LA VOLÉE : si le joueur n'a pas encore ses missions du jour/semaine, elles sont tirées (`ensureMissionsForUser`)
 *   puis incrémentées, pour que la première action de la journée compte. `tcgUsable` = `isTcgEnabled()`.
 * - Jour ET semaine séparés : l'incrément s'applique à la mission ACTIVE du type, de la période COURANTE, dans chaque portée.
 *   Une période passée n'est jamais modifiée.
 * - Borné à la cible, ACTIVE → COMPLETED idempotent (`applyMissionProgress`). Aucune punition, rien n'est généré en cas de refus.
 * - Types Steam : seulement si le joueur partage son activité Steam (`steamPlayXpEnabled` + Steam lié), sinon aucune écriture.
 * - Membre sans Membership ACTIVE : aucune écriture. Isolation par communauté (client scopé).
 * - Mêmes verrous que la génération et le coffre (membre, puis verrou consultatif des missions) : pas de perte d'incrément.
 */

const TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

export interface MissionProgressOutcome {
  /** Missions dont la progression a changé. */
  updated: number;
  /** Missions passées à COMPLETED par CET appel. */
  completed: number;
}

const NOTHING: MissionProgressOutcome = { updated: 0, completed: 0 };

/** Vrai si le type n'est proposé qu'aux joueurs qui partagent Steam (dérivé du prédicat du catalogue, sans liste en double). */
function requiresSteamSharing(missionType: string): boolean {
  const def = getMissionType(missionType);
  if (!def) return false;
  const scope = MISSION_SCOPES.find(sc => def.weights[sc] !== undefined);
  if (!scope) return false;
  return !def.eligible({ ...EMPTY_MISSION_CONTEXT, tcgUsable: true, cardsAvailable: true, recyclableCopies: 99, canCraft: true, canTrade: true, unvotedWishlistGames: 99 }, scope)
    && def.eligible({ ...EMPTY_MISSION_CONTEXT, steamShared: true }, scope);
}

export async function recordMissionProgress(
  userId: string, communityId: string | null, missionType: string, amount: number, now: Date = new Date(),
): Promise<MissionProgressOutcome> {
  if (!isMissionsEnabled()) return NOTHING;
  if (!getMissionType(missionType)) return NOTHING;
  if (!Number.isFinite(amount) || Math.floor(amount) < 1) return NOTHING;
  const id = await statsCommunityIdForSession(communityId);
  if (requiresSteamSharing(missionType)) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { steamId64: true, steamPlayXpEnabled: true } });
    if (!user || !sharesSteamActivity(user)) return NOTHING;
  }
  const ensured = await ensureMissionsForUser(userId, id, now, { tcgUsable: isTcgEnabled() });
  if (!ensured.ok) return NOTHING; // pas membre actif : rien d'écrit

  return prisma.$transaction(async (tx) => {
    if (!(await lockCommunityProgress(tx, id, userId))) return NOTHING;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`missions:${id}:${userId}`}, 0))`;
    const scopedDb = scopedTransactionPrisma(tx, { communityIds: [id], includesDefault: false });
    let updated = 0;
    let completed = 0;
    for (const scope of MISSION_SCOPES) {
      const rows = await scopedDb.missionAssignment.findMany({
        where: { communityId: id, userId, scope, periodKey: missionPeriodKey(scope, now), missionType, status: "ACTIVE" },
      });
      for (const row of rows) {
        const next = applyMissionProgress({ target: row.target, progress: row.progress, status: row.status }, amount);
        if (next.progress === row.progress && next.status === row.status) continue;
        const res = await scopedDb.missionAssignment.updateMany({
          where: { id: row.id, communityId: id, status: "ACTIVE" },
          data: { progress: next.progress, status: next.status, completedAt: next.completedNow ? now : null },
        });
        if (res.count === 0) continue;
        updated += 1;
        if (next.completedNow) completed += 1;
      }
    }
    return { updated, completed };
  }, TX_OPTIONS);
}
