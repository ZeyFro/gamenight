import { teamGameLabel } from "@/lib/community-teams-rules";
import { teamCapacity } from "@/lib/community-team-command-rules";
import { z } from "zod";
import { getCommunityTeamsCommunityId, joinCommunityTeam, listCommunityTeams, teamCooldownEndFor } from "@/lib/community-teams";
import { teamCooldownMessage } from "@/lib/team-cooldown";
import { TeamRecruitmentMode } from "@prisma/client";
import { editSetupResponse } from "@/lib/discord-rest";
import { requestTeamSpaceMemberSync } from "@/lib/discord-team-space-hooks";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { isTeamManageSubcommand, type TeamCommandReply, type TeamManageSubcommand } from "@/lib/discord-team-manage-types";
import type { InteractionOutput } from "@/lib/discord-interactions";

const snowflake = z.string().regex(/^[0-9]{16,20}$/);
const interactionSchema = z.object({
  type: z.literal(2),
  application_id: snowflake,
  token: z.string().min(1).max(2048),
  guild_id: snowflake.optional(),
  member: z.object({ user: z.object({ id: snowflake, bot: z.literal(false).optional() }) }).optional(),
  data: z.object({
    name: z.enum(["equipe", "famille"]),
    options: z.array(z.object({
      type: z.literal(1),
      name: z.enum(["liste", "moi", "rejoindre", "creer", "inviter", "quitter", "dissoudre", "titre", "infos"]),
      options: z.array(z.object({ name: z.string(), type: z.number(), value: z.unknown().optional() })).optional(),
    })).length(1),
    // Utilisateurs résolus d'une option `membre` (type 6) : sert seulement à refuser un bot.
    resolved: z.object({ users: z.record(z.string(), z.object({ bot: z.boolean().optional() }).passthrough()).optional() }).passthrough().optional(),
  }),
});

const ephemeral = (content: string): InteractionOutput => ({
  status: 200,
  body: { type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } },
});

/** `/famille` (nouvelle commande) : ouverte seulement si la valeur exacte est `true` ; `/equipe` reste l'alias actif. */
export function isFamilleCommandEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DISCORD_FAMILLE_COMMAND_ENABLED === "true";
}

/**
 * Contexte commun aux commandes d'équipe (`/equipe`, `/projet`) : compte lié,
 * communauté d'équipes active, serveur Discord correspondant. Un seul endroit
 * pour ces vérifications, jamais dupliquées dans un second handler.
 */
export async function resolveTeamCommandContext(
  guildId: string,
  discordId: string
): Promise<{ ok: true; userId: string; communityId: string } | { ok: false; message: string }> {
  const user = await prisma.user.findUnique({ where: { discordId }, select: { id: true } });
  if (!user) return { ok: false, message: "Associe d’abord ton compte Discord à GameNight pour utiliser les familles." };

  const communityId = await getCommunityTeamsCommunityId(user.id);
  if (!communityId) return { ok: false, message: "Les familles ne sont pas disponibles pour ton compte GameNight." };
  const community = await prisma.community.findUnique({
    where: { id: communityId },
    select: { discordGuildId: true, status: true, communityTeamsEnabled: true },
  });
  if (community?.discordGuildId !== guildId || community.status !== "ACTIVE" || !community.communityTeamsEnabled) {
    return { ok: false, message: "Sélectionne ce serveur dans GameNight avant d’utiliser cette commande." };
  }
  return { ok: true, userId: user.id, communityId };
}

/** Limites en mémoire par minute et par personne (5 par défaut) ; `inviter` : 60 (une invitation par seconde, équipe de 50). */
const ACTION_RATE_LIMITS: Record<string, number> = { inviter: 60, titre: 30, infos: 10 };

/** Contrôle des options des sous-commandes de gestion : exactement celles que le manifeste déclare. */
function invalidManageOptions(name: TeamManageSubcommand, options: Array<{ name: string; type: number; value?: unknown }>): string | null {
  if (name === "creer") {
    const nom = options.find((option) => option.name === "nom");
    const mode = options.find((option) => option.name === "mode");
    return options.length >= 1 && options.length <= 2 && nom?.type === 3 && typeof nom.value === "string" && nom.value.length > 0 && nom.value.length <= 100 &&
      (!mode || (mode.type === 3 && ["OPEN", "APPLICATION", "INVITE_ONLY"].includes(String(mode.value)))) ? null : "Commande invalide : vérifie les options de la commande.";
  }
  const expected: Record<TeamManageSubcommand, Array<{ name: string; type: number }>> = {
    creer: [{ name: "nom", type: 3 }],
    inviter: [{ name: "membre", type: 6 }],
    titre: [{ name: "membre", type: 6 }, { name: "titre", type: 3 }],
    quitter: [], dissoudre: [], infos: [],
  };
  const wanted = expected[name];
  const valid = options.length === wanted.length && wanted.every((spec) => {
    const found = options.find((option) => option.name === spec.name);
    return found?.type === spec.type && typeof found.value === "string" && found.value.length > 0 && found.value.length <= 100;
  });
  return valid ? null : "Commande invalide : vérifie les options de la commande.";
}

async function commandResult(guildId: string, discordId: string, action: "liste" | "moi" | "rejoindre", teamId?: string) {
  const context = await resolveTeamCommandContext(guildId, discordId);
  if (!context.ok) return context.message;
  const user = { id: context.userId };
  const communityId = context.communityId;

  if (action === "rejoindre") {
    if (!teamId) return "Indique l’identifiant de la famille affiché par `/famille liste` (ou `/equipe liste`).";
    const result = await joinCommunityTeam(user.id, communityId, teamId);
    // Accès au salon privé de la famille : file des espaces (aucun appel Discord direct, no-op sans le drapeau).
    if (result === "joined") await requestTeamSpaceMemberSync({ communityId, teamId, discordId });
    if (result === "cooldown") return teamCooldownMessage("self", await teamCooldownEndFor(prisma, user.id, communityId));
    return {
      joined: "Tu as rejoint la famille.",
      already: "Tu fais déjà partie de cette famille.",
      closed: "Le recrutement de cette famille est fermé.",
      application_required: "Cette famille recrute sur candidature : pose ta candidature sur GameNight.",
      full: "Cette famille est complète.",
      missing: "Cette famille n’est pas accessible dans ce serveur.",
      unavailable: "Les familles ne sont pas disponibles pour ton compte GameNight.",
      already_team: "Tu fais déjà partie d’une famille de cette communauté.",
    }[result];
  }

  const teams = await listCommunityTeams(user.id, communityId);
  const visible = action === "moi"
    ? teams.filter(team => team.members.some(member => member.userId === user.id))
      : teams.filter(team => team.isRecruiting && team.recruitmentMode === TeamRecruitmentMode.OPEN && team._count.members < teamCapacity(team.maxMembers));
  if (visible.length === 0) return action === "moi" ? "Tu n’as pas de famille active dans ce serveur." : "Aucune famille ne recrute pour le moment.";

  return `${action === "moi" ? "Tes familles" : "Familles qui recrutent"} :\n${visible.slice(0, 12).map(team => {
    const count = team._count.members;
    return `• ${team.name.replace(/[\r\n]/g, " ")} — ${teamGameLabel(team)} · ${team.platform} · ${count}/${teamCapacity(team.maxMembers)} · ID ${team.id}`;
  }).join("\n")}`.slice(0, 1900);
}

export function handleSignedTeamCommand(input: unknown): InteractionOutput {
  const parsed = interactionSchema.safeParse(input);
  if (!parsed.success) return ephemeral("Commande invalide.");
  const interaction = parsed.data;
  if (!interaction.guild_id || !interaction.member?.user.id) return ephemeral("Cette commande s’utilise dans un serveur.");
  if (interaction.data.name === "famille" && !isFamilleCommandEnabled()) {
    return ephemeral("La commande /famille est en préparation sur ce serveur. Utilise `/equipe` en attendant.");
  }

  const subcommand = interaction.data.options[0];
  const options = subcommand.options ?? [];
  let teamId: string | undefined;
  if (subcommand.name === "rejoindre") {
    const idOption = options[0];
    if (
      options.length !== 1 ||
      (idOption.name !== "equipe_id" && idOption.name !== "famille_id") ||
      idOption.type !== 3 ||
      typeof idOption.value !== "string"
    ) {
      return ephemeral("Indique l’identifiant de la famille affiché par `/famille liste` (ou `/equipe liste`).");
    }
    const id = z.string().trim().min(1).max(191).safeParse(idOption.value);
    if (!id.success) return ephemeral("Identifiant de famille invalide.");
    teamId = id.data;
  } else if (isTeamManageSubcommand(subcommand.name)) {
    const invalid = invalidManageOptions(subcommand.name, options);
    if (invalid) return ephemeral(invalid);
  } else if (options.length !== 0) {
    return ephemeral("Commande invalide.");
  }

  const applicationId = interaction.application_id;
  const token = interaction.token;
  const guildId = interaction.guild_id;
  const discordId = interaction.member.user.id;
  const action = subcommand.name;
  const targetId = typeof options.find((option) => option.name === "membre")?.value === "string" ? String(options.find((option) => option.name === "membre")?.value) : "";
  const targetIsBot = interaction.data.resolved?.users?.[targetId]?.bot === true;
  // Compteur en mémoire par instance : ne garantit PAS une limite distribuée
  // (remis à zéro à chaque cold start, un compteur par instance serverless). `inviter` ajoute une limite partagée (discord-team-manage).
  if (!checkRateLimit(discordId, `discord-equipe:${action}`, { limit: ACTION_RATE_LIMITS[action] ?? 5, windowMs: 60_000 })) {
    return ephemeral("Trop de requêtes, réessaie dans une minute.");
  }
  return {
    status: 200,
    body: { type: 5, data: { flags: 64 } },
    runTeam: async () => {
      let reply: TeamCommandReply;
      try {
        if (isTeamManageSubcommand(action)) {
          // Chargé à la demande : `discord-team-manage` importe ce module (contexte commun), jamais l'inverse en statique.
          const { runTeamManageCommand } = await import("@/lib/discord-team-manage");
          reply = await runTeamManageCommand({ guildId, discordId, subcommand: action, options, targetIsBot });
        } else {
          reply = await commandResult(guildId, discordId, action, teamId);
        }
      } catch (error) {
        logger.error("discord-team-command", error, { guildId });
        reply = "La commande n’a pas pu aboutir. Vérifie ta famille dans GameNight avant de réessayer.";
      }
      const content = typeof reply === "string" ? reply : reply.content;
      const components = typeof reply === "string" ? undefined : reply.components;
      const sent = await editSetupResponse({ applicationId, token, content, ...(components ? { components } : {}), deadline: new Date(Date.now() + 10_000) });
      if (!sent.ok) logger.error("discord-team-command", "Réponse éphémère Discord non livrée.", { guildId, kind: sent.kind });
    },
  };
}
