import { claimSoloTowerChallenge, getTowerChallengeState } from "@/lib/tower-challenges";
import { captureTowerMeasureBaseline } from "@/lib/tower-steam-measure";
import { isChallengeExpired } from "@/lib/tower-challenge-expiry";
import { towerProveSentence } from "@/lib/tower-proof-expectation";

/**
 * Tirage « Tirer mon défi » : UNE seule fonction pour `/tower defi` (Discord) et la server action du site. Les règles
 * (délai de 12 h, étage, exclusions, anti-doublon, rejeu par `requestKey`, isolation par communauté du client scopé)
 * vivent dans `claimSoloTowerChallenge` ; ce module y ajoute le départ de la mesure Steam, commun aux deux canaux,
 * et le refus de re-tirage quand un défi est déjà en cours (demandé par le site uniquement).
 */
export type SoloDrawResult =
  | { status: "CLAIMED"; attemptId: string; replayed: boolean }
  | { status: "IN_PROGRESS"; attemptId: string }
  | { status: "COOLDOWN" | "NO_CHALLENGE" | "INVALID" | "DISABLED" | "UNAVAILABLE" };

export async function drawSoloTowerChallenge(input: {
  communityId: string;
  userId: string;
  requestKey: string;
  /** Site : un défi à réaliser ou en vote bloque tout nouveau tirage. `/tower defi` garde sa règle historique (12 h). */
  refuseIfInProgress?: boolean;
}): Promise<SoloDrawResult> {
  const { refuseIfInProgress, ...actorAndKey } = input;
  const actor = { communityId: input.communityId, userId: input.userId };
  if (refuseIfInProgress) {
    const state = await getTowerChallengeState(actor);
    if (state.status === "STATE") {
      const now = new Date();
      const current = state.attempts.find(attempt => attempt.status === "SUBMITTED"
        || (attempt.status === "ASSIGNED" && !isChallengeExpired(attempt, now)));
      if (current) return { status: "IN_PROGRESS", attemptId: current.id };
    }
  }
  const claim = await claimSoloTowerChallenge(actorAndKey);
  if (claim.status === "CLAIMED") {
    // Défi mesuré Steam : départ du temps de jeu relevé dès l'attribution (le cron prend le relais en cas d'échec).
    if (!claim.replayed && claim.measured) await captureTowerMeasureBaseline({ ...actor, attemptId: claim.attemptId });
    return { status: "CLAIMED", attemptId: claim.attemptId, replayed: claim.replayed };
  }
  return { status: claim.status };
}

/** Messages du site (même fond que `feedback` de `/tower defi`). */
export const TOWER_DRAW_MESSAGES = {
  COOLDOWN: "Tu as déjà reçu un défi récemment. Le prochain sera disponible 12 heures après son attribution.",
  NO_CHALLENGE: "Aucun défi n’est disponible pour tes jeux pour le moment.",
  DISABLED: "Les défis de la Tour ne sont pas encore ouverts pour cette communauté.",
  NOT_MEMBER: "Il faut être membre actif de cette communauté pour tirer un défi.",
  RATE: "Trop de demandes, réessaie dans une minute.",
  UNAVAILABLE: "Les défis de la Tour ne sont pas accessibles pour ton compte sur cette communauté.",
  INVALID: "Impossible de tirer un défi pour le moment. Recharge la page puis réessaie.",
} as const;

export type TowerDrawView = {
  id: string;
  title: string;
  instructions: string;
  rewardFloors: number;
  expiresAt: string;
  prove: string;
};

/** Défi tiré ou en cours, avec la phrase « Prouve : … » (même source que `/tower defi`). */
export async function loadTowerDrawView(actor: { communityId: string; userId: string }, attemptId: string): Promise<TowerDrawView | null> {
  const state = await getTowerChallengeState({ ...actor, attemptId });
  const attempt = state.status === "STATE" ? state.attempts[0] : undefined;
  if (!attempt) return null;
  return {
    id: attempt.id, title: attempt.title, instructions: attempt.instructions, rewardFloors: attempt.rewardFloors,
    expiresAt: attempt.expiresAt.toISOString(),
    prove: towerProveSentence({ allowsPastProof: attempt.allowsPastProof ?? false, proofCode: attempt.proofCode ?? null, measureKind: attempt.measureKind }),
  };
}
