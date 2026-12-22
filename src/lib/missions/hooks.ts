import { logger } from "@/lib/logger";
import { isMissionsEnabled } from "@/lib/missions/config";

/**
 * Enveloppe des branchements aux événements existants (modèle de `runTcgHook`) : une panne des missions est JOURNALISÉE (jamais
 * avalée) et ne fait jamais échouer l'événement hôte (clôture de soirée, synchro Steam, ouverture de booster, recyclage…).
 */
export async function runMissionsHook<T>(label: string, fallback: T, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    logger.error("missions-progress", error, { hook: label });
    return fallback;
  }
}

/**
 * Point d'entrée UNIQUE des services hôtes : `recordMissionProgress` sous `runMissionsHook`, sans effet (et sans même charger le
 * module) tant que `MISSIONS_ENABLED` est éteint. L'import est dynamique pour ne pas créer de cycle avec `tcg/booster-service`
 * (le service des missions crédite un booster T04, et les services TCG signalent leurs évènements aux missions).
 * À appeler UNIQUEMENT quand l'évènement est NOUVEAU (jamais sur un rejeu idempotent) et déjà acté.
 */
export async function trackMissionProgress(
  label: string, userId: string, communityId: string | null, missionType: string, amount: number, now: Date = new Date(),
): Promise<void> {
  if (!isMissionsEnabled()) return;
  await runMissionsHook(label, undefined, async () => {
    const { recordMissionProgress } = await import("@/lib/missions/progress-service");
    await recordMissionProgress(userId, communityId, missionType, amount, now);
  });
}

/**
 * Garantit le tirage des missions de la période AVANT un évènement hôte qui réduit sa propre éligibilité : un vote wishlist
 * retire un jeu « sans vote », donc un tirage fait après lui (`recordMissionProgress`) refuserait la mission au joueur à qui il
 * restait exactement assez de jeux. Mêmes garanties que `trackMissionProgress` : sans effet si l'interrupteur est éteint, une
 * panne est journalisée et ne bloque pas l'évènement (le tirage se fait alors après lui). Passer le même `now` aux deux appels.
 */
export async function ensureMissionsDrawn(label: string, userId: string, communityId: string, now: Date): Promise<void> {
  if (!isMissionsEnabled()) return;
  await runMissionsHook(label, undefined, async () => {
    const [{ ensureMissionsForUser }, { isTcgEnabled }] = await Promise.all([import("@/lib/missions/mission-service"), import("@/lib/tcg/config")]);
    await ensureMissionsForUser(userId, communityId, now, { tcgUsable: isTcgEnabled() });
  });
}
