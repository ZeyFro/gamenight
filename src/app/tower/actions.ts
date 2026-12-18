"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { checkRateLimit } from "@/lib/rate-limit";
import { replaceTowerChallenge } from "@/lib/tower-challenge-replacement";
import { getCurrentUser } from "@/lib/current-user";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { submitTowerChallengeAppeal, submitTowerChallengeProofFromSite, voteTowerChallenge } from "@/lib/tower-challenges";
import { addTowerProofImage, removeTowerProofImage } from "@/lib/tower-proof-images";
import { TOWER_PROOF_IMAGE_MESSAGES } from "@/lib/tower-proof-images-shared";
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

export type TowerProofFormState = { status: "IDLE" | "OK" | "ERROR"; message?: string };

async function proofActor(rateKey: string) {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) return { error: "Connecte-toi pour envoyer ta preuve." } as const;
  const communityId = await resolveActiveCommunityId(user.id);
  if (!communityId) return { error: TOWER_DRAW_MESSAGES.NOT_MEMBER } as const;
  if (!checkRateLimit(user.id, rateKey, { limit: 20 })) return { error: TOWER_DRAW_MESSAGES.RATE } as const;
  const actor = await resolveTowerSiteActor(communityId, user.id);
  if (!actor.ok) return { error: TOWER_DRAW_MESSAGES[actor.reason] } as const;
  return { communityId, userId: user.id } as const;
}

/** Étape 3, ajout d'UNE image (3 au maximum, 3 Mo, images seulement) : l'auteur du défi seul, jamais la communauté du formulaire. */
export async function addTowerProofImageAction(_previous: TowerProofFormState, formData: FormData): Promise<TowerProofFormState> {
  const who = await proofActor("towerProofImage");
  if ("error" in who) return { status: "ERROR", message: who.error };
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) return { status: "ERROR", message: "Choisis une image à ajouter." };
  const result = await addTowerProofImage({ ...who, attemptId: String(formData.get("attemptId") ?? ""), file });
  if (result.status !== "ADDED") return { status: "ERROR", message: TOWER_PROOF_IMAGE_MESSAGES[result.status] };
  revalidatePath("/tower");
  return { status: "OK", message: "Image ajoutée." };
}

export async function removeTowerProofImageAction(formData: FormData): Promise<void> {
  const who = await proofActor("towerProofImage");
  if ("error" in who) return;
  await removeTowerProofImage({ ...who, attemptId: String(formData.get("attemptId") ?? ""), path: String(formData.get("path") ?? "") });
  revalidatePath("/tower");
}

const PROOF_SEND_MESSAGES: Record<string, string> = {
  SUBMITTED: "Preuve envoyée ! Elle est soumise au vote de la communauté, sur le site et sur Discord.",
  NO_IMAGE: "Ajoute au moins une image avant d’envoyer ta preuve.",
  ALREADY_SUBMITTED: "Ta preuve est déjà envoyée.",
  CLOSED: "La preuve de ce défi ne peut plus être envoyée.",
  EXPIRED: "Ce défi a expiré : plus aucune preuve ne peut être déposée.",
  UNAVAILABLE: TOWER_PROOF_IMAGE_MESSAGES.UNAVAILABLE,
  INVALID: "Impossible d’envoyer la preuve. Recharge la page puis réessaie.",
};

/** Étape 3, envoi : texte court facultatif ; les images déjà ajoutées partent avec. Le bot publie le fil de vote dans ⚡・épreuves. */
export async function sendTowerProofAction(_previous: TowerProofFormState, formData: FormData): Promise<TowerProofFormState> {
  const who = await proofActor("towerProofSend");
  if ("error" in who) return { status: "ERROR", message: who.error };
  const result = await submitTowerChallengeProofFromSite({
    ...who, attemptId: String(formData.get("attemptId") ?? ""), proofText: String(formData.get("proofText") ?? ""),
    publicationConsent: formData.get("publicationConsent") === "on",
  });
  if (result.status === "SUBMITTED") revalidatePath("/tower");
  return { status: result.status === "SUBMITTED" ? "OK" : "ERROR", message: PROOF_SEND_MESSAGES[result.status] ?? PROOF_SEND_MESSAGES.INVALID };
}

export type TowerVoteFormState = { status: "IDLE" | "OK" | "ERROR"; message?: string };

const VOTE_MESSAGES: Record<string, string> = {
  VOTED: "Vote enregistré.",
  VOTE_CHANGED: "Vote modifié.",
  ALREADY_VOTED: "Tu as déjà voté sur cette preuve (sur le site ou sur Discord) : un seul vote par personne.",
  SELF_VOTE: "Tu ne peux pas voter sur ta propre preuve.",
  VOTER_NOT_ACTIVE: "Il faut être membre actif de la communauté pour voter.",
  VOTER_TOO_RECENT: "Tu pourras voter après 3 jours dans la communauté.",
  CLOSED: "Le vote sur cette preuve est clos.",
  ARCHIVED: "Cette preuve n’est plus ouverte au vote.",
  UNAVAILABLE: "Cette preuve n’est pas disponible.",
  DISABLED: TOWER_DRAW_MESSAGES.DISABLED,
  INVALID: "Impossible d’enregistrer ton vote. Recharge la page puis réessaie.",
};

/**
 * Vote ✅ / ❌ depuis le site : MÊME fonction que le bouton Discord (`voteTowerChallenge`), donc un seul décompte, une clé d'unicité
 * défi + votant, l'auteur exclu, 3 jours d'ancienneté, quorum et clôture inchangés.
 */
export async function voteTowerProofAction(_previous: TowerVoteFormState, formData: FormData): Promise<TowerVoteFormState> {
  const who = await proofActor("towerProofVote");
  if ("error" in who) return { status: "ERROR", message: who.error };
  const result = await voteTowerChallenge({ ...who, attemptId: String(formData.get("attemptId") ?? ""), approve: formData.get("approve") === "yes" });
  if (result.status === "VOTED" || result.status === "VOTE_CHANGED") revalidatePath("/tower");
  const ok = result.status === "VOTED" || result.status === "VOTE_CHANGED";
  return { status: ok ? "OK" : "ERROR", message: VOTE_MESSAGES[result.status] ?? VOTE_MESSAGES.INVALID };
}
