"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { checkRateLimit } from "@/lib/rate-limit";
import { replaceTowerChallenge } from "@/lib/tower-challenge-replacement";
import { getCurrentUser } from "@/lib/current-user";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { submitTowerChallengeAppeal } from "@/lib/tower-challenges";
import { TOWER_DRAW_MESSAGES, drawSoloTowerChallenge, loadTowerDrawView, type TowerDrawView } from "@/lib/tower-solo-draw";
import { resolveTowerSiteActor } from "@/lib/tower-site-actor";

export type TowerAppealFormState = { status: string };

export async function submitTowerChallengeAppealAction(
  _previous: TowerAppealFormState,
  formData: FormData,
): Promise<TowerAppealFormState> {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) return { status: "UNAVAILABLE" };
  const communityId = await resolveActiveCommunityId(user.id);
  if (!communityId) return { status: "UNAVAILABLE" };
  const result = await submitTowerChallengeAppeal({
    communityId,
    userId: user.id,
    attemptId: String(formData.get("attemptId") ?? ""),
    reason: String(formData.get("reason") ?? ""),
  });
  if (result.status === "APPEAL_SUBMITTED") revalidatePath("/tower");
  return { status: result.status };
}

export type TirerMonDefiState = {
  status: "IDLE" | "CLAIMED" | "IN_PROGRESS" | "ERROR";
  message?: string;
  challenge?: TowerDrawView;
};

/**
 * « Tirer mon défi » depuis le site : même tirage que `/tower defi` (`drawSoloTowerChallenge`), mêmes interrupteurs
 * (TOWER_CHALLENGES_ENABLED + réglage de la communauté), communauté active de l'acteur, jamais celle du formulaire.
 * Un défi déjà en cours est renvoyé sans nouveau tirage ; la clé `requestKey` rend le rejeu idempotent.
 */
export async function tirerMonDefiAction(_previous: TirerMonDefiState, formData: FormData): Promise<TirerMonDefiState> {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) return { status: "ERROR", message: "Connecte-toi pour tirer un défi." };
  const communityId = await resolveActiveCommunityId(user.id);
  if (!communityId) return { status: "ERROR", message: TOWER_DRAW_MESSAGES.NOT_MEMBER };
  if (!checkRateLimit(user.id, "tirerMonDefi")) return { status: "ERROR", message: TOWER_DRAW_MESSAGES.RATE };
  const actor = await resolveTowerSiteActor(communityId, user.id);
  if (!actor.ok) return { status: "ERROR", message: TOWER_DRAW_MESSAGES[actor.reason] };
  const result = await drawSoloTowerChallenge({
    communityId, userId: user.id, requestKey: String(formData.get("requestKey") ?? ""), refuseIfInProgress: true,
  });
  if (result.status === "CLAIMED" || result.status === "IN_PROGRESS") {
    revalidatePath("/tower");
    const challenge = await loadTowerDrawView({ communityId, userId: user.id }, result.attemptId);
    if (challenge) return { status: result.status, challenge };
    return { status: "ERROR", message: TOWER_DRAW_MESSAGES.INVALID };
  }
  return { status: "ERROR", message: TOWER_DRAW_MESSAGES[result.status] };
}

/** Remplace le défi solo en cours quand son jeu n'est pas possédé (communauté active de l'acteur, jamais celle du formulaire). */
export async function replaceTowerChallengeAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) redirect("/");
  const communityId = await resolveActiveCommunityId(user.id);
  if (!communityId) redirect("/tower?remplacement=UNAVAILABLE");
  if (!checkRateLimit(user.id, "replaceTowerChallenge")) redirect("/tower?remplacement=RATE");
  const result = await replaceTowerChallenge({ communityId, userId: user.id, attemptId: String(formData.get("attemptId") ?? "") });
  revalidatePath("/tower");
  redirect(`/tower?remplacement=${result.status}`);
}
