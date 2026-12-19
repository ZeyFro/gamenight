import { z } from "zod";
import { logger } from "@/lib/logger";
import { editSetupResponse } from "@/lib/discord-rest";
import { checkRateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { getProjectsCommunityId, listProjects, getProject, createProject, applyToProject, withdrawFromProject, decideProjectEntry } from "@/lib/projects";
import { projectOrganizerEnabled } from "@/lib/projects-rules";
import { parseDateAndTime } from "@/lib/wallclock";
import { gameNightLine } from "@/lib/discord-links";
import type { InteractionOutput } from "@/lib/discord-interactions";

const snowflake = z.string().regex(/^[0-9]{16,20}$/);
const SUBCOMMANDS = ["liste", "voir", "rejoindre", "quitter", "creer", "valider"] as const;
type Subcommand = (typeof SUBCOMMANDS)[number];
type Options = Array<{ name: string; value?: string | number | boolean }>;
const WRITE_SUBCOMMANDS = new Set<Subcommand>(["rejoindre", "quitter", "creer", "valider"]);
const MAX_CONTENT = 1_900;

const interactionSchema = z.object({
  type: z.literal(2), application_id: snowflake, token: z.string().min(1).max(2048), guild_id: snowflake.optional(),
  member: z.object({ user: z.object({ id: snowflake, bot: z.literal(false).optional() }) }).optional(),
  data: z.object({ name: z.literal("projet"), options: z.array(z.object({
    type: z.literal(1), name: z.enum(SUBCOMMANDS),
    options: z.array(z.object({ name: z.string().min(1).max(40), type: z.number(), value: z.union([z.string().max(1000), z.number(), z.boolean()]).optional() })).max(6).optional(),
  })).length(1) }),
});

const ephemeral = (content: string): InteractionOutput => ({
  status: 200, body: { type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } },
});
export const projectCommandEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env.DISCORD_PROJECT_COMMAND_ENABLED === "true";
export const projectWriteEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env.DISCORD_PROJECT_WRITE_ENABLED === "true";
const clean = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
const text = (options: Options, name: string): string => {
  const value = options.find((option) => option.name === name)?.value;
  return typeof value === "string" ? value.trim() : "";
};

export function findProject<T extends { id: string; name: string }>(projects: T[], query: string): T | null {
  const needle = query.trim().toLocaleLowerCase("fr-FR");
  if (!needle) return null;
  const byId = projects.find((project) => project.id === query.trim());
  if (byId) return byId;
  const byName = projects.filter((project) => project.name.toLocaleLowerCase("fr-FR") === needle);
  return byName.length === 1 ? byName[0] : null;
}

function projectPath(projectId: string): string { return `/projets/${encodeURIComponent(projectId)}`; }
function linkLine(projectId: string): string { return gameNightLine(projectPath(projectId)) ?? `Fiche GameNight : ${projectPath(projectId)}`; }

export async function resolveProjectCommandContext(guildId: string, discordId: string) {
  const user = await prisma.user.findUnique({ where: { discordId }, select: { id: true } });
  if (!user) return { ok: false as const, message: "Associe d’abord ton compte Discord à GameNight pour utiliser les projets." };
  const communityId = await getProjectsCommunityId(user.id);
  if (!communityId) return { ok: false as const, message: "Les projets ne sont pas disponibles pour ton compte GameNight." };
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { discordGuildId: true, status: true } });
  if (community?.discordGuildId !== guildId || community.status !== "ACTIVE") return { ok: false as const, message: "Sélectionne ce serveur dans GameNight avant d’utiliser cette commande." };
  return { ok: true as const, userId: user.id, communityId };
}

function renderProject(project: Awaited<ReturnType<typeof getProject>>) {
  if (!project) return "Projet introuvable dans ce serveur.";
  const state = project.status === "OPEN" ? "ouvert" : "clôturé";
  const participants = project.participants.map((participant) => clean(participant.name)).join(", ") || "aucun";
  const pending = project.isOrganizer && project.pending.length
    ? `\nCandidatures à traiter : ${project.pending.map((entry) => `${clean(entry.name)} (ID ${entry.id})`).join(", ")}` : "";
  return [
    `🗂️ **${clean(project.name)}** — ${project.gameName ? `${clean(project.gameName)} · ` : ""}${state}`,
    clean(project.description).slice(0, 500),
    `Organisateur : ${clean(project.organizerName)} · Participants : ${project.participants.length}${project.maxEntries ? `/${project.maxEntries}` : ""}`,
    `ID ${project.id}`, linkLine(project.id), `Participants : ${participants}${pending}`,
  ].join("\n").slice(0, MAX_CONTENT);
}

async function commandResult(guildId: string, discordId: string, subcommand: Subcommand, options: Options): Promise<string> {
  if (!projectOrganizerEnabled()) return "Les projets à organisateur ne sont pas encore activés.";
  const context = await resolveProjectCommandContext(guildId, discordId);
  if (!context.ok) return context.message;
  const { userId, communityId } = context;

  if (subcommand === "liste") {
    const projects = (await listProjects(userId, communityId)).filter((project) => project.status === "OPEN");
    if (!projects.length) return "Aucun projet ouvert pour le moment. Ouvre `/projets` dans GameNight pour en créer un.";
    return projects.slice(0, 12).map((project) =>
      `• **${clean(project.name)}** — ${project.gameName ? `${clean(project.gameName)} · ` : ""}${project.acceptedCount}${project.maxEntries ? `/${project.maxEntries}` : ""} participant(s) · ID ${project.id}\n${linkLine(project.id)}`
    ).join("\n").slice(0, MAX_CONTENT);
  }
  if (subcommand === "creer") {
    const name = text(options, "nom");
    const description = text(options, "description");
    const endDate = text(options, "fin");
    const endTime = text(options, "heure") || "23:59";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate) || !/^\d{2}:\d{2}$/.test(endTime)) return "Indique la fin au format date AAAA-MM-JJ et heure HH:mm.";
    const maxEntries = options.find((option) => option.name === "places")?.value;
    const result = await createProject(userId, communityId, {
      name, description, gameName: text(options, "jeu"), maxEntries: typeof maxEntries === "number" ? maxEntries : undefined,
    }, parseDateAndTime(endDate, endTime));
    if (!result.ok) return ({ invalid: "Vérifie le nom, l’objectif et la limite de participants.", too_soon: "La fin doit être au moins une heure plus tard.", too_far: "La fin ne peut pas dépasser 90 jours.", member_required: "Tu dois être membre actif de cette communauté.", disabled: "Les projets ne sont pas activés." } as Record<string, string>)[result.reason] ?? "Le projet n’a pas pu être créé.";
    return `✅ Projet créé.\n${linkLine(result.projectId)}`;
  }
  const projects = await listProjects(userId, communityId);
  const found = findProject(projects, text(options, "projet"));
  if (!found) return "Projet introuvable ou nom ambigu : utilise `/projet liste` (ou l’ID affiché).";
  if (subcommand === "voir") return renderProject(await getProject(userId, communityId, found.id));
  if (subcommand === "rejoindre") {
    const result = await applyToProject(userId, communityId, found.id, text(options, "message"));
    if (!result.ok) return ({ closed: "Ce projet est clôturé.", own: "Tu es l’organisateur de ce projet.", pending: "Ta candidature est déjà en attente.", member: "Tu participes déjà à ce projet.", declined: "Ta candidature a été refusée.", full: "Ce projet est complet.", missing: "Projet introuvable.", invalid: "Message trop long (300 caractères maximum).", disabled: "Les projets ne sont pas activés.", member_required: "Tu dois être membre actif de cette communauté." } as Record<string, string>)[result.reason] ?? "La candidature n’a pas abouti.";
    return `✅ Candidature transmise à l’organisateur.\n${linkLine(found.id)}`;
  }
  if (subcommand === "quitter") {
    const result = await withdrawFromProject(userId, communityId, found.id);
    return result.ok ? `Tu as quitté le projet.\n${linkLine(found.id)}` : `Retrait impossible (${result.reason}). ${linkLine(found.id)}`;
  }
  const entryId = text(options, "candidature");
  const decision = text(options, "decision");
  if (!entryId || (decision !== "ACCEPT" && decision !== "DECLINE")) return "Indique l’ID de candidature et la décision.";
  const view = await getProject(userId, communityId, found.id);
  if (!view?.isOrganizer || !view.pending.some((entry) => entry.id === entryId)) return "Cette candidature n’est pas en attente sur ce projet.";
  const verdict = await decideProjectEntry(userId, communityId, entryId, decision);
  if (!verdict.ok) return `Décision impossible (${verdict.reason}). ${linkLine(found.id)}`;
  return `${decision === "ACCEPT" ? "Candidature validée" : "Candidature refusée"}.\n${linkLine(found.id)}`;
}

export function handleSignedProjectCommand(input: unknown): InteractionOutput {
  const parsed = interactionSchema.safeParse(input);
  if (!parsed.success) return ephemeral("Commande invalide.");
  const interaction = parsed.data;
  if (!interaction.guild_id || !interaction.member?.user.id) return ephemeral("Cette commande s’utilise dans un serveur.");
  if (!projectCommandEnabled()) return ephemeral("`/projet` n’est pas encore ouvert sur ce serveur.");
  const subcommand = interaction.data.options[0];
  if (WRITE_SUBCOMMANDS.has(subcommand.name) && !projectWriteEnabled()) return ephemeral("Les actions de projet depuis Discord ne sont pas encore ouvertes. Utilise GameNight.");
  const options: Options = (subcommand.options ?? []).map(({ name, value }) => ({ name, value: value as string | number | boolean | undefined }));
  const applicationId = interaction.application_id;
  const token = interaction.token;
  const guildId = interaction.guild_id;
  const discordId = interaction.member.user.id;
  if (!checkRateLimit(discordId, `discord-projet:${subcommand.name}`, { limit: 5, windowMs: 60_000 })) return ephemeral("Trop de requêtes, réessaie dans une minute.");
  return {
    status: 200, body: { type: 5, data: { flags: 64 } },
    runTeam: async () => {
      let content: string;
      try { content = await commandResult(guildId, discordId, subcommand.name, options); }
      catch (error) { logger.error("discord-projet", error, { guildId }); content = "La commande n’a pas pu aboutir. Vérifie le projet dans GameNight avant de réessayer."; }
      const sent = await editSetupResponse({ applicationId, token, content: content.slice(0, MAX_CONTENT), deadline: new Date(Date.now() + 10_000) });
      if (!sent.ok) logger.error("discord-projet", "Réponse éphémère Discord non livrée.", { guildId, kind: sent.kind });
    },
  };
}
