"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSeasonPassEnabled } from "@/lib/season-pass/config";
import type { GrantableReward } from "@/lib/season-pass/rules";
import { claimReachedSeasonPassTiers, claimSeasonPassTier, type ClaimTierResult } from "@/lib/season-pass/service";
import { runMemberAction, type ActionResult } from "@/lib/session-member";

const REFUSALS: Record<Exclude<ClaimTierResult["status"], "claimed">, string> = {
  disabled: "Le pass de saison n’est pas ouvert.",
  invalid: "Ce palier n’existe pas.",
  locked: "Il te manque des points pour ce palier.",
  blocked: "Cette récompense n’est pas encore disponible.",
  already_claimed: "Tu as déjà récupéré cette récompense.",
  not_member: "Tu dois être membre actif d’une communauté pour continuer.",
};

/** Récupère un palier, ou tous ceux déjà atteints (`null`). Rejouer un appel ne donne jamais deux fois. */
export async function claimSeasonPassAction(tier: number | null): Promise<ActionResult<{ rewards: GrantableReward[] }>> {
  const result = await runMemberAction(
    { name: "seasonPassClaim", enabled: isSeasonPassEnabled(), schema: z.number().int().positive().nullable(), input: tier },
    async (member, wanted) => {
      if (wanted === null) {
        const rewards = await claimReachedSeasonPassTiers(member);
        return rewards.length > 0 ? { ok: true as const, rewards } : { ok: false as const, error: "Aucune récompense à récupérer." };
      }
      const claim = await claimSeasonPassTier(member, wanted);
      return claim.status === "claimed" ? { ok: true as const, rewards: [claim.reward] } : { ok: false as const, error: REFUSALS[claim.status] };
    },
  );
  // Le solde d'XP est dans le cadre de toutes les pages.
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
