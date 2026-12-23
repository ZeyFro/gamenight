"use server";

import { revalidatePath } from "next/cache";
import { isMissionsEnabled } from "@/lib/missions/config";
import { claimDailyChest, claimWeeklyChest } from "@/lib/missions/mission-service";
import { runMemberAction, type ActionResult } from "@/lib/session-member";
import { isTcgEnabled } from "@/lib/tcg/config";
import { noInputSchema } from "@/lib/validations";

/**
 * Coffres des missions (contrat : docs/CARTES_MISSIONS_ECRANS.md). Exigent `MISSIONS_ENABLED` ET `TCG_ENABLED`. Rejouer un appel ne
 * crédite jamais deux fois.
 */

/** Pages qui affichent un coffre ou le stock de boosters. */
function refreshAfterChest(result: { ok: boolean }) {
  if (result.ok) for (const path of ["/missions", "/cartes"]) revalidatePath(path);
}

/** Coffre du jour : +1 booster quand toutes les missions du jour sont terminées. */
export async function openDailyChestAction(): Promise<ActionResult<{ boosters: number }>> {
  const tcgUsable = isTcgEnabled();
  const result = await runMemberAction(
    { name: "missionsChest", enabled: isMissionsEnabled() && tcgUsable, schema: noInputSchema, input: undefined },
    ({ userId, communityId }) => claimDailyChest(userId, communityId, new Date(), { tcgUsable }),
  );
  refreshAfterChest(result);
  return result;
}

/** Coffre de la semaine : +1 booster par palier atteint et pas encore ouvert, en un seul appel. */
export async function openWeeklyChestAction(): Promise<ActionResult<{ boosters: number; credited: number }>> {
  const tcgUsable = isTcgEnabled();
  const result = await runMemberAction(
    { name: "missionsChest", enabled: isMissionsEnabled() && tcgUsable, schema: noInputSchema, input: undefined },
    ({ userId, communityId }) => claimWeeklyChest(userId, communityId, new Date(), { tcgUsable }),
  );
  refreshAfterChest(result);
  return result;
}
