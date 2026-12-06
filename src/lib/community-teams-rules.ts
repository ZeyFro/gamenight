import { z } from "zod";

export const communityTeamSchema = z.object({
  gameId: z.string().trim().min(1).max(191),
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().min(10).max(1000),
  platform: z.string().trim().min(1).max(40),
  maxMembers: z.coerce.number().int().min(2).max(8),
});

/** Libellé du jeu d'une équipe : les équipes créées par `/equipe creer` n'ont pas de jeu principal. */
export const TEAM_NO_GAME_LABEL = "Multi-jeux";
export const teamGameLabel = (team: { game?: { name: string } | null }): string => team.game?.name ?? TEAM_NO_GAME_LABEL;
