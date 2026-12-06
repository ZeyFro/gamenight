import type { DiscordActionRow } from "@/lib/discord-rest";

/** Types et noms des sous-commandes de gestion de `/equipe`, sans dépendance lourde (importés statiquement par `discord-team-command.ts`). */
export const TEAM_MANAGE_SUBCOMMANDS = ["creer", "inviter", "quitter", "dissoudre", "titre", "infos"] as const;
export type TeamManageSubcommand = (typeof TEAM_MANAGE_SUBCOMMANDS)[number];
export const isTeamManageSubcommand = (value: string): value is TeamManageSubcommand =>
  (TEAM_MANAGE_SUBCOMMANDS as readonly string[]).includes(value);

export type TeamCommandReply = string | { content: string; components?: DiscordActionRow[] };
export type TeamCommandOption = { name: string; value?: unknown };
