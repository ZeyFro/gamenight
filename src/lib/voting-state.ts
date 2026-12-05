export type VotingState = "open" | "open-empty" | "closed" | "closed-empty";

/**
 * État unique du vote d'une soirée en statut VOTING, partagé par le badge
 * de statut et le compte à rebours. `closesAtMs` et `nowMs` doivent être
 * dans la même convention (heure murale de Paris). Un vote est fermé dès
 * que l'échéance est atteinte (`now >= closesAt`), cohérent avec
 * `isVotingOpen`.
 */
export function getVotingState(input: {
  closesAtMs: number;
  nowMs: number;
  proposalCount: number;
}): VotingState {
  const closed = input.nowMs >= input.closesAtMs;
  const empty = input.proposalCount === 0;
  if (closed) return empty ? "closed-empty" : "closed";
  return empty ? "open-empty" : "open";
}

export function votingBadgeLabel(state: VotingState): string {
  return state === "closed" || state === "closed-empty"
    ? "Vote fermé"
    : "Vote en cours";
}
