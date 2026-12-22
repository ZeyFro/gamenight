"use server";

import { isMissionsEnabled } from "@/lib/missions/config";
import { claimDailyChest, claimWeeklyChest } from "@/lib/missions/mission-service";
import { runMemberAction, type ActionResult } from "@/lib/session-member";
import { isTcgEnabled } from "@/lib/tcg/config";
import { noInputSchema } from "@/lib/validations";

/**
 * Coffres des missions (contrat : docs/CARTES_MISSIONS_ECRANS.md). Exigent `MISSIONS_ENABLED` ET `TCG_ENABLED`. Rejouer un appel ne
 * crédite jamais deux fois. L'écran ajoutera son chemin à revalider : aucun n'existe encore.
 */

/** Coffre du jour : +1 booster quand toutes les missions du jour sont terminées. */
export async function openDailyChestAction(): Promise<ActionResult<{ boosters: number }>> {
  const tcgUsable = isTcgEnabled();
  return runMemberAction(
    { name: "missionsChest", enabled: isMissionsEnabled() && tcgUsable, schema: noInputSchema, input: undefined },
    ({ userId, communityId }) => claimDailyChest(userId, communityId, new Date(), { tcgUsable }),
  );
}

/** Coffre de la semaine : +1 booster par palier atteint et pas encore ouvert, en un seul appel. */
export async function openWeeklyChestAction(): Promise<ActionResult<{ boosters: number; credited: number }>> {
  const tcgUsable = isTcgEnabled();
  return runMemberAction(
    { name: "missionsChest", enabled: isMissionsEnabled() && tcgUsable, schema: noInputSchema, input: undefined },
    ({ userId, communityId }) => claimWeeklyChest(userId, communityId, new Date(), { tcgUsable }),
  );
}
