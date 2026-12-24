import "server-only";
import type { ChestView, WeeklyChestView } from "@/lib/missions/chest-rules";
import { isMissionsEnabled } from "@/lib/missions/config";
import { getCurrentMissions, type MissionView } from "@/lib/missions/mission-service";
import { nextParisMidnight, nextParisMonday } from "@/lib/paris-reset";
import { readAsMember, type ScreenState } from "@/lib/session-member";
import { prisma } from "@/lib/prisma";
import { isTcgEnabled } from "@/lib/tcg/config";
import { hasDrawableCard } from "@/lib/tcg/drawable-cards";

/** Lecture des missions pour les composants serveur (contrat : docs/CARTES_MISSIONS_ECRANS.md). */

export interface MissionsScreen {
  daily: { missions: MissionView[]; resetsAt: Date };
  weekly: { missions: MissionView[]; resetsAt: Date };
  /** Un coffre donne des boosters : `disabled` tant que le jeu de cartes est fermé, les missions restent jouables. */
  chests: { state: "disabled" } | { state: "ok"; daily: ChestView; weekly: WeeklyChestView; /** `false` : les boosters gagnés sont gardés, mais ne s'ouvrent pas encore. */ cardsAvailable: boolean };
}

/**
 * Missions en cours. La PREMIÈRE lecture d'une période tire les missions du membre (écriture idempotente de `ensureMissionsForUser`) :
 * recharger la page ne change jamais le tirage. N'ouvre aucun coffre.
 */
export async function getMissionsScreen(): Promise<ScreenState<MissionsScreen>> {
  return readAsMember(isMissionsEnabled(), async ({ userId, communityId }) => {
    const now = new Date();
    const tcgUsable = isTcgEnabled();
    const current = await getCurrentMissions(userId, communityId, now, { tcgUsable });
    // Interrupteur déjà vérifié : le seul refus restant est une adhésion qui vient de prendre fin.
    if (!current.ok) return null;
    return {
      daily: { missions: current.daily, resetsAt: nextParisMidnight(now) },
      weekly: { missions: current.weekly, resetsAt: nextParisMonday(now) },
      chests: tcgUsable ? { state: "ok", daily: current.dailyChest, weekly: current.weeklyChest, cardsAvailable: await hasDrawableCard(prisma) } : { state: "disabled" },
    };
  });
}
