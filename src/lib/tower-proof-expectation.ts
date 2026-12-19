import { towerProofRuleNotice } from "@/lib/tower-challenge-categories";

/**
 * Preuve attendue d'un défi solo : source UNIQUE de la phrase affichée par `/tower defi` (Discord) et par le site
 * (« Prouve : … »). Texte brut, sans mise en forme propre à un canal (le gras Discord est ajouté par l'appelant).
 */
export function towerProofExpectation(attempt: { allowsPastProof: boolean; proofCode: string | null }): string | null {
  if (attempt.allowsPastProof) return towerProofRuleNotice(true);
  if (attempt.proofCode) {
    return `Code de preuve : ${attempt.proofCode}. Inscris-le dans le jeu si possible, sinon dans la composition GameNight qui accompagne la capture. Il associe les éléments, mais ne prouve pas la date de capture.`;
  }
  return null;
}

/** Phrase du site : « Prouve : … », ou la mesure Steam automatique quand aucune preuve n'est à déposer. */
export function towerProveSentence(attempt: { allowsPastProof: boolean; proofCode: string | null; measureKind?: string | null }): string {
  if (attempt.measureKind) return "Prouve : rien à déposer, ce défi est mesuré automatiquement sur Steam (garde ton profil Steam public).";
  const expectation = towerProofExpectation(attempt);
  return expectation ? `Prouve : ${expectation}` : "Prouve : dépose une capture dans le salon des épreuves Discord.";
}
