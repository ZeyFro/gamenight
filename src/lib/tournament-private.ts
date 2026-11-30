import type { Prisma } from "@prisma/client";

/** `TOURNAMENT_PRIVATE_ENABLED` (valeur exacte `true`) : ouvre seulement la CRÉATION d'un tournoi privé ; le filtre de lecture, lui, reste toujours actif. */
export function isTournamentPrivateEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.TOURNAMENT_PRIVATE_ENABLED === "true";
}

/**
 * Filtre de visibilité à mettre dans un `AND: [...]` de TOUTE lecture de tournois : un tournoi privé n'est vu que par
 * son créateur et ses invités. Toujours appliqué, flag éteint compris (échec fermé) ; sans tournoi privé, aucun effet.
 */
export function tournamentVisibleWhere(viewerId: string | null): Prisma.TournamentWhereInput {
  if (!viewerId) return { isPrivate: false };
  return { OR: [{ isPrivate: false }, { createdById: viewerId }, { inviteeIds: { array_contains: [viewerId] } }] };
}
