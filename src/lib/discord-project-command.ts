import { z } from "zod";
import { teamCapacity } from "@/lib/community-team-command-rules";
import { logger } from "@/lib/logger";
import { editSetupResponse } from "@/lib/discord-rest";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  joinCommunityTeam,
  leaveCommunityTeam,
  listCommunityTeams,
  setCommunityTeamRecruitment,
} from "@/lib/community-teams";
import { teamGameLabel } from "@/lib/community-teams-rules";
import { prisma } from "@/lib/prisma";
import { teamCooldownEndFor } from "@/lib/community-teams";
import { teamCooldownMessage } from "@/lib/team-cooldown";
import { resolveTeamCommandContext } from "@/lib/discord-team-command";
import { requestTeamSpaceMemberSync } from "@/lib/discord-team-space-hooks";
import { enqueueTeamSpaceSync, teamSpaceQueueEnabled } from "@/lib/discord-team-space-queue";
import { countTeamSpaces, readTeamSpaceLink } from "@/lib/discord-team-space-service";
import { teamSpaceLimit } from "@/lib/discord-team-spaces";
import type { InteractionOutput } from "@/lib/discord-interactions";

/**
 * `/projet` : vocabulaire « projet » (aventure multigaming, guilde, coop) sur les
 * équipes EXISTANTES (`CommunityTeam`). Façade assumée : mêmes données, mêmes
 * services de `community-teams.ts` (#370 : 2 à 8 joueurs, une équipe par joueur et
 * par communauté, délai de 7 jours, capitaine `captainId ?? createdById`) et même
 * contexte que `/equipe` (`resolveTeamCommandContext`, `discord-team-command.ts`).
 * Aucune règle ni modèle dupliqué : un projet créé ici apparaît dans `/equipe liste`
 * et sur `/equipes`, et inversement.
 *
 * Interdits tenus : aucun appel Discord pour un salon ou un rôle (la sous-commande
 * `espace` ne fait qu'enfiler une demande, exécutée par l'executor derrière
 * `DISCORD_TEAM_SPACES_ENABLED`), aucun XP, aucun étage.
 *
 * Verrous : `DISCORD_PROJECT_COMMAND_ENABLED` (lecture) puis
 * `DISCORD_PROJECT_WRITE_ENABLED` (rejoindre, quitter, recrutement, espace ; `creer` renvoie seulement vers `/equipe creer`).
 */
const snowflake = z.string().regex(/^[0-9]{16,20}$/);
const SUBCOMMANDS = ["liste", "voir", "rejoindre", "quitter", "creer", "recrutement", "espace"] as const;
type Subcommand = (typeof SUBCOMMANDS)[number];
const WRITE_SUBCOMMANDS = new Set<Subcommand>(["rejoindre", "quitter", "recrutement", "espace"]);
const MAX_CONTENT = 1_900;

const interactionSchema = z.object({
  type: z.literal(2),
  application_id: snowflake,
  token: z.string().min(1).max(2048),
  guild_id: snowflake.optional(),
  member: z.object({ user: z.object({ id: snowflake, bot: z.literal(false).optional() }) }).optional(),
  data: z.object({
    name: z.literal("projet"),
    options: z
      .array(
        z.object({
          type: z.literal(1),
          name: z.enum(SUBCOMMANDS),
          options: z
            .array(z.object({ name: z.string().min(1).max(40), type: z.number(), value: z.union([z.string().max(1_000), z.number(), z.boolean()]).optional() }))
            .max(6)
            .optional(),
        })
      )
      .length(1),
  }),
});

const ephemeral = (content: string): InteractionOutput => ({
  status: 200,
  body: { type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } },
});

export const projectCommandEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env.DISCORD_PROJECT_COMMAND_ENABLED === "true";
export const projectWriteEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env.DISCORD_PROJECT_WRITE_ENABLED === "true";

type Team = Awaited<ReturnType<typeof listCommunityTeams>>[number];
type Options = Array<{ name: string; value?: string | number | boolean }>;

const clean = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
const text = (options: Options, name: string): string => {
  const value = options.find((option) => option.name === name)?.value;
  return typeof value === "string" ? value.trim() : "";
};

/** Identifiant exact ou nom exact (sans casse) ; un nom partagé par plusieurs projets est refusé. */
export function findProject(teams: Team[], query: string): { kind: "FOUND"; team: Team } | { kind: "NONE" } {
  const needle = query.trim().toLocaleLowerCase("fr-FR");
  if (!needle) return { kind: "NONE" };
  const byId = teams.find((team) => team.id === query.trim());
  if (byId) return { kind: "FOUND", team: byId };
  const byName = teams.filter((team) => team.name.toLocaleLowerCase("fr-FR") === needle);
  return byName.length === 1 ? { kind: "FOUND", team: byName[0] } : { kind: "NONE" };
}

export function renderProjectList(teams: Team[]): string {
  const open = teams.filter((team) => team.isRecruiting && team._count.members < teamCapacity(team.maxMembers));
  // `/projet` est une façade sur les ÉQUIPES (`CommunityTeam`). Une équipe sans ligne `Project`
  // n'est donc pas un projet à organisateur : ne jamais la présenter comme telle (constat Production
  // du 02/12/2026 : « TEST RECETTE — équipe temporaire » affichée comme projet recrutant).
  const hint = "ℹ️ Les projets à organisateur (date de fin, candidatures validées) sont sur GameNight : /projets.";
  if (open.length === 0) return `Aucune équipe ne recrute pour le moment.\n${hint}`;
  return `🛡️ Équipes qui recrutent :\n${open
    .slice(0, 12)
    .map((team) => `• ${clean(team.name)} — ${teamGameLabel(team)} · ${clean(team.platform)} · ${team._count.members}/${teamCapacity(team.maxMembers)} · ID ${team.id}`)
    .join("\n")}\n${hint}`.slice(0, MAX_CONTENT);
}

export function renderProjectDetail(team: Team): string {
  const captain = team.captain?.discordName ?? team.createdBy.discordName;
  return [
    `🛡️ Équipe **${clean(team.name)}** — ${teamGameLabel(team)} · ${clean(team.platform)}`,
    `Objectif : ${clean(team.description ?? "")}`.slice(0, 600),
    `Places : ${team._count.members}/${teamCapacity(team.maxMembers)} · ${team.isRecruiting ? "recrute" : "ne recrute pas"}`,
    `Capitaine : ${clean(captain)}`,
    `Membres : ${team.members.map((member) => clean(member.user.discordName)).join(", ") || "aucun"}`,
    `ID ${team.id}`,
  ].join("\n").slice(0, MAX_CONTENT);
}

const JOIN_MESSAGES = {
  joined: "✅ Tu as rejoint le projet. Il apparaît dans ton profil et dans GameNight.",
  already: "Tu participes déjà à ce projet.",
  closed: "Ce projet ne recrute pas pour le moment.",
  full: "Ce projet est complet.",
  missing: "Projet introuvable dans ce serveur.",
  unavailable: "Les projets ne sont pas disponibles pour ton compte GameNight.",
  already_team: "Tu fais déjà partie d’une équipe de cette communauté.",
} as const;

/**
 * `/projet creer` ne crée plus d'équipe (décision du 05/12/2026) : une équipe se crée par `/equipe creer` (nom seul,
 * jusqu'à 50 joueurs, un salon privé). La sous-commande reste déclarée pour les clients Discord qui ont encore l'ancienne
 * définition en cache ; elle renvoie seulement vers `/equipe creer`, sans lecture ni écriture en base.
 */
export const PROJECT_CREATE_REDIRECT_MESSAGE =
  "Les équipes se créent maintenant avec `/equipe creer nom:<nom de l’équipe>` (jusqu’à 50 joueurs, un salon privé). `/projet` reste pour retrouver, rejoindre ou quitter une équipe existante.";

async function requestSpace(userId: string, communityId: string, team: Team): Promise<string> {
  if ((team.captainId ?? team.createdById) !== userId) return "Seul le capitaine peut demander l’espace Discord du projet.";
  if (!teamSpaceQueueEnabled()) return "L’espace Discord des projets n’est pas encore ouvert.";
  const link = await readTeamSpaceLink({ teamId: team.id, communityId });
  if (link.status === "migration_required") return "L’espace Discord n’est pas encore disponible (association non migrée).";

  // Espaces déclarés complets (texte + vocal) : on vérifie leur existence réelle
  // au lieu d’affirmer qu’ils sont là. Une ressource supprimée à la main est
  // signalée au staff, jamais recréée d’office.
  if (link.status === "linked" && link.voiceChannelId && !link.archived) {
    const result = await enqueueTeamSpaceSync({ teamId: team.id, communityId, intent: "reconcile" });
    return result === "queued"
      ? "✅ Les deux salons privés (texte et vocal) sont associés à ce projet. GameNight vérifie qu’ils existent toujours ; si l’un a été supprimé, le staff est prévenu (aucune recréation automatique pour éviter un doublon)."
      : "L’espace Discord n’a pas pu être vérifié : le serveur de la communauté n’est pas relié ou les équipes sont désactivées.";
  }

  // Refus explicite avant toute écriture quand le quota produit est atteint.
  if (link.status === "unlinked") {
    const used = await countTeamSpaces({ communityId });
    const limit = teamSpaceLimit();
    if (used !== null && used >= limit) {
      return `Tous les espaces privés de la communauté sont pris pour le moment (${used}/${limit}) : aucun salon n’a été créé pour ton projet. Ton espace sera créé automatiquement dès qu’une place se libère, sans rien refaire de ton côté.`;
    }
  }

  const result = await enqueueTeamSpaceSync({ teamId: team.id, communityId, intent: "provision" });
  return result === "queued"
    ? "✅ Demande enregistrée : GameNight prépare le salon textuel privé permanent et le salon vocal privé permanent du projet. Rien n’est créé en direct ; l’état sera confirmé après l’exécution."
    : "L’espace Discord n’a pas pu être demandé : le serveur de la communauté n’est pas relié ou les équipes sont désactivées.";
}

async function commandResult(guildId: string, discordId: string, subcommand: Subcommand, options: Options): Promise<string> {
  if (subcommand === "creer") return PROJECT_CREATE_REDIRECT_MESSAGE;
  const context = await resolveTeamCommandContext(guildId, discordId);
  if (!context.ok) return context.message;
  const { userId, communityId } = context;

  const teams = await listCommunityTeams(userId, communityId);
  if (subcommand === "liste") return renderProjectList(teams);
  const found = findProject(teams, text(options, "projet"));
  if (found.kind === "NONE") return "Projet introuvable ou nom ambigu : utilise `/projet liste` (ou l’ID affiché).";
  const { team } = found;

  if (subcommand === "voir") return renderProjectDetail(team);
  if (subcommand === "rejoindre") {
    const result = await joinCommunityTeam(userId, communityId, team.id);
    if (result === "joined") await requestTeamSpaceMemberSync({ communityId, teamId: team.id, discordId });
    if (result === "cooldown") return teamCooldownMessage("self", await teamCooldownEndFor(prisma, userId, communityId));
    return JOIN_MESSAGES[result];
  }
  if (subcommand === "quitter") {
    const result = await leaveCommunityTeam(userId, communityId, team.id);
    if (result === "left") {
      await requestTeamSpaceMemberSync({ communityId, teamId: team.id, discordId });
      return `Tu as quitté **${clean(team.name)}**. Un délai de 7 jours s’applique avant de rejoindre une autre équipe.`;
    }
    // D5 : le dernier départ dissout le projet et supprime ses salons ; la confirmation explicite se donne sur le site (jamais depuis Discord).
    if (result === "confirm_dissolution" || result === "leader") return "Tu es le dernier membre : quitter dissout le projet et supprime ses salons. Confirme depuis GameNight (`/equipes`).";
    if (result === "active_challenges") return "Ce projet a des défis en cours : termine-les avant de le quitter.";
    if (result === "open_report_or_appeal") return "Un signalement ou une contestation est ouvert : le projet ne peut pas être dissous pour le moment.";
    return "Projet introuvable ou tu n’y participais pas.";
  }
  if (subcommand === "recrutement") {
    const open = options.find((option) => option.name === "ouvert")?.value;
    if (typeof open !== "boolean") return "Indique `ouvert` : oui ou non.";
    const saved = await setCommunityTeamRecruitment(userId, communityId, team.id, open);
    if (saved === "saved") return open ? `✅ **${clean(team.name)}** recrute.` : `✅ **${clean(team.name)}** ne recrute plus.`;
    return saved === "full" ? "Ce projet est complet : libère une place avant de recruter." : "Seul le capitaine peut changer le recrutement.";
  }
  return requestSpace(userId, communityId, team);
}

/** Réponse différée (`runTeam`) : même callback que `/equipe`, aucun accès SQL/Discord avant l'ACK. */
export function handleSignedProjectCommand(input: unknown): InteractionOutput {
  const parsed = interactionSchema.safeParse(input);
  if (!parsed.success) return ephemeral("Commande invalide.");
  const interaction = parsed.data;
  if (!interaction.guild_id || !interaction.member?.user.id) return ephemeral("Cette commande s’utilise dans un serveur.");
  if (!projectCommandEnabled()) return ephemeral("`/projet` n’est pas encore ouvert sur ce serveur. `/equipe` donne déjà accès aux mêmes équipes.");
  const subcommand = interaction.data.options[0];
  if (WRITE_SUBCOMMANDS.has(subcommand.name) && !projectWriteEnabled()) {
    return ephemeral("Rejoindre, quitter ou recruter depuis `/projet` n’est pas encore ouvert. `/equipe` reste disponible.");
  }
  const options: Options = (subcommand.options ?? []).map(({ name, value }) => ({ name, value }));
  const { application_id: applicationId, token, guild_id: guildId } = interaction;
  const discordId = interaction.member.user.id;
  // Compteur en mémoire par instance : pas de limite distribuée (voir `/equipe`).
  if (!checkRateLimit(discordId, `discord-projet:${subcommand.name}`, { limit: 5, windowMs: 60_000 })) {
    return ephemeral("Trop de requêtes, réessaie dans une minute.");
  }
  return {
    status: 200,
    body: { type: 5, data: { flags: 64 } },
    runTeam: async () => {
      let content: string;
      try {
        content = await commandResult(guildId, discordId, subcommand.name, options);
      } catch (error) {
        logger.error("discord-projet", error, { guildId });
        content = "La commande n’a pas pu aboutir. Vérifie ton projet dans GameNight avant de réessayer.";
      }
      const sent = await editSetupResponse({ applicationId, token, content: content.slice(0, MAX_CONTENT), deadline: new Date(Date.now() + 10_000) });
      if (!sent.ok) logger.error("discord-projet", "Réponse éphémère Discord non livrée.", { guildId, kind: sent.kind });
    },
  };
}
