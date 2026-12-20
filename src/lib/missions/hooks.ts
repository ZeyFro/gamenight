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
