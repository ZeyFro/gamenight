import { safeTowerErrorCategory } from "@/lib/discord-tower-error-category";
import { z } from "zod";
import type { InteractionOutput } from "@/lib/discord-interactions";
import { editSetupResponse } from "@/lib/discord-rest";
import { logger } from "@/lib/logger";
import { addSoloTowerChallengeDefinition, assignSoloTowerChallengeDefinition, deactivateSoloTowerChallengeDefinition, importSoloTowerChallengeStarterPack, importTeamTowerChallengeStarterPack, listSoloTowerChallengeDefinitions, retireSoloTowerChallenge, retireTeamTowerChallenge } from "@/lib/tower-challenges";

const snowflake = z.string().regex(/^[0-9]{16,20}$/);
const values = z.array(z.object({
  type: z.number().int(),
  name: z.string().min(1).max(32),
  value: z.union([z.string().max(1500), z.number().int(), z.boolean()]),
})).max(7);
const inputSchema = z.object({
  type: z.literal(2),
  id: snowflake,
  application_id: snowflake,
  token: z.string().min(1).max(2048),
  guild_id: snowflake,
  channel_id: snowflake,
  member: z.object({
    permissions: z.string().regex(/^\d+$/),
    user: z.object({ id: snowflake }),
  }),
  data: z.object({
    name: z.literal("tower-admin"),
    options: z.array(z.object({
      type: z.literal(1),
      name: z.enum(["ajouter", "ajouter-mesure", "attribuer", "defis", "desactiver", "importer", "importer-equipe", "retirer-defi"]),
      options: values.optional(),
    })).length(1),
  }),
});
const addSchema = z.object({
  titre: z.string().trim().min(1).max(120),
  consigne: z.string().trim().min(1).max(1500),
  etages: z.number().int().min(1).max(20),
});
// `/tower-admin ajouter` : `jeu` facultatif = appid Steam du jeu exigé (jeu déjà présent dans GameNight). Aucune autre option.
const addWithGameSchema = addSchema.extend({ jeu: z.number().int().min(1).max(2_000_000_000).optional() }).strict();
// Défi mesurable Steam : `cible` = minutes de jeu (mesure « temps ») ou nombre de succès (mesure « succes », sans nom de succès).
const addMeasuredSchema = addSchema.extend({
  mesure: z.enum(["temps", "succes"]),
  appid: z.number().int().min(1).max(2_000_000_000),
  cible: z.number().int().min(1).max(100_000),
  succes: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_.-]+$/).optional(),
}).refine(input => input.mesure === "succes" || input.succes === undefined, { message: "Un nom de succès exige la mesure « succes »" });
const deactivateSchema = z.object({ id: z.string().min(1).max(64) });
const assignSchema = z.object({ defi: z.string().min(1).max(64), membre: z.string().regex(/^[0-9]{16,20}$/) }).strict();
const retireSchema = z.object({ joueur: z.string().regex(/^[0-9]{16,20}$/), equipe: z.boolean().optional() }).strict();
const MANAGE_GUILD = BigInt(0x20);
const ADMINISTRATOR = BigInt(0x8);
const EPHEMERAL = 64;
const quiet = (content: string): InteractionOutput => ({
  status: 200, body: { type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } },
});
const ack: InteractionOutput = { status: 200, body: { type: 5, data: { flags: EPHEMERAL } } };

function canManageGuild(permissions: string): boolean {
  return (BigInt(permissions) & (MANAGE_GUILD | ADMINISTRATOR)) !== BigInt(0);
}
function parseOptions(options: z.infer<typeof values>) {
  if (new Set(options.map(option => option.name)).size !== options.length) return null;
  return Object.fromEntries(options.map(option => [option.name, option.value]));
}
function messageFor(status: string): string {
  switch (status) {
    case "CREATED": return "✅ Défi solo ajouté au catalogue. Il ne sera proposé que lorsque les défis seront activés.";
    case "DUPLICATE": return "Un défi solo actif porte déjà ce titre.";
    case "GAME_NOT_FOUND": return "Aucun jeu GameNight n’a cet appid Steam : ajoute d’abord le jeu à une bibliothèque (ou synchronise Steam), puis recommence.";
    case "DEACTIVATED": return "Défi désactivé pour les prochaines attributions. Les tentatives en cours restent intactes.";
    case "ALREADY_INACTIVE": return "Ce défi est déjà désactivé.";
    case "NOT_FOUND": return "Aucun défi solo correspondant à cet ID dans ce serveur.";
    case "MEMBER_BUSY": return "Ce membre a déjà un défi solo en cours non expiré.";
    case "MEMBER_NOT_FOUND": return "Ce membre n’est pas un membre actif de ce serveur.";
    case "RETIRED": return "✅ Défi solo en cours retiré. Rien n’est supprimé, aucun étage n’est accordé ; le joueur pourra en tirer un autre selon les règles habituelles.";
    case "RETIRED_TEAM": return "✅ Défi de famille en cours retiré (clôturé comme rejeté : aucune XP, aucune victoire, rien n’est supprimé). Les membres peuvent de nouveau quitter la famille.";
    case "NO_ACTIVE_TEAM": return "La famille de ce joueur n’a aucun défi de famille en cours : rien n’a été modifié.";
    case "NO_TEAM": return "Ce joueur n’a pas de famille dans ce serveur : rien n’a été modifié.";
    case "NO_ACTIVE": return "Ce joueur n’a aucun défi solo en cours : rien n’a été modifié.";
    case "SUBMITTED": return "Le défi de ce joueur est déjà soumis au vote : il ne peut pas être retiré. Rien n’a été modifié.";
    case "UNAVAILABLE": return "Aucune communauté GameNight active n’est configurée pour ce serveur.";
    default: return "La demande est invalide ou n’a pas pu être traitée.";
  }
}

/** Appelé par la route seulement après validation de la signature Ed25519 du corps brut. */
export function handleSignedTowerAdminInteraction(body: unknown, timestamp: string | null): InteractionOutput {
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return { status: 400 };
  const interaction = parsed.data;
  const seconds = Number(timestamp);
  if (!timestamp || !Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300
    || interaction.application_id !== process.env.DISCORD_CLIENT_ID
    || interaction.guild_id !== process.env.TOWER_DISCORD_GUILD_ID) return { status: 400 };
  if (!canManageGuild(interaction.member.permissions)) return quiet("Il faut la permission « Gérer le serveur » pour gérer le catalogue The Tower.");

  const command = interaction.data.options[0];
  const args = command.options ?? [];
  const parsedArgs = parseOptions(args);
  if (!parsedArgs) return { status: 400 };
  if (command.name === "ajouter") {
    const input = addWithGameSchema.safeParse(parsedArgs);
    if (!input.success || args.length < 3 || args.length > 4 || args.some(option => option.type !== 3 && option.type !== 4)) return { status: 400 };
  } else if (command.name === "ajouter-mesure") {
    const input = addMeasuredSchema.safeParse(parsedArgs);
    if (!input.success || args.length < 6 || args.some(option => option.type !== 3 && option.type !== 4)) return { status: 400 };
  } else if (command.name === "attribuer") {
    const input = assignSchema.safeParse(parsedArgs);
    if (!input.success || args.length !== 2 || args.some(option => option.name === "defi" ? option.type !== 3 : option.name === "membre" ? option.type !== 6 : true)) return { status: 400 };
  } else if (command.name === "retirer-defi") {
    const input = retireSchema.safeParse(parsedArgs);
    if (!input.success || args.length < 1 || args.length > 2 || args.some(option => option.name === "joueur" ? option.type !== 6 : option.name === "equipe" ? option.type !== 5 : true)) return { status: 400 };
  } else if (command.name === "desactiver") {
    const input = deactivateSchema.safeParse(parsedArgs);
    if (!input.success || args.length !== 1 || args[0].type !== 3) return { status: 400 };
  } else if (command.name === "defis") {
    const input = z.object({ page: z.number().int().min(1).max(10000).optional() }).safeParse(parsedArgs);
    if (!input.success || args.length > 1 || args.some(option => option.name !== "page" || option.type !== 4)) return { status: 400 };
  } else if (args.length !== 0) {
    return { status: 400 };
  }
  return { ...ack, runTower: async () => {
    let content = "Impossible de traiter le catalogue maintenant.";
    try {
      if (command.name === "ajouter") {
        const input = addWithGameSchema.parse(parsedArgs);
        const result = await addSoloTowerChallengeDefinition({
          guildId: interaction.guild_id, title: input.titre, instructions: input.consigne, rewardFloors: input.etages,
          ...(input.jeu !== undefined ? { requiredSteamAppId: input.jeu } : {}),
        });
        content = result.status === "CREATED" && result.gameName
          ? `✅ Défi solo ajouté au catalogue, jeu exigé : ${result.gameName.slice(0, 80)}. Il n’est proposé qu’aux joueurs qui possèdent ce jeu dans leur bibliothèque GameNight ; un joueur qui ne le possède plus peut le remplacer une fois (si le remplacement est activé).`
          : messageFor(result.status);
      } else if (command.name === "ajouter-mesure") {
        const input = addMeasuredSchema.parse(parsedArgs);
        const result = await addSoloTowerChallengeDefinition({
          guildId: interaction.guild_id, title: input.titre, instructions: input.consigne, rewardFloors: input.etages,
          measureKind: input.mesure === "temps" ? "STEAM_PLAYTIME" : "STEAM_ACHIEVEMENT", measureAppId: input.appid, measureTarget: input.cible,
          ...(input.succes ? { measureAchievement: input.succes } : {}),
        });
        content = result.status === "CREATED"
          ? "✅ Défi mesurable Steam ajouté. Il n’est proposé qu’aux joueurs avec un compte Steam lié qui possèdent le jeu, et seulement si la validation automatique est activée."
          : messageFor(result.status);
      } else if (command.name === "attribuer") {
        const input = assignSchema.parse(parsedArgs);
        const result = await assignSoloTowerChallengeDefinition({
          guildId: interaction.guild_id, definitionId: input.defi, memberId: input.membre,
          adminUserId: interaction.member.user.id, requestKey: "admin-assign-" + interaction.id,
        });
        content = result.status === "ASSIGNED"
          ? `✅ Défi « ${result.title.slice(0, 80)} » attribué à <@${input.membre}>. Échéance : <t:${Math.floor((result.expiresAt ?? Date.now()) / 1000)}:f>.`
            + (result.replayed ? " Aucune nouvelle tentative (rejeu)." : "")
          : messageFor(result.status);
      } else if (command.name === "retirer-defi") {
        const input = retireSchema.parse(parsedArgs);
        const retire = input.equipe ? retireTeamTowerChallenge : retireSoloTowerChallenge;
        const result = await retire({ guildId: interaction.guild_id, memberId: input.joueur, adminUserId: interaction.member.user.id });
        content = messageFor(result.status);
      } else if (command.name === "desactiver") {
        const input = deactivateSchema.parse(parsedArgs);
        const result = await deactivateSoloTowerChallengeDefinition({ guildId: interaction.guild_id, definitionId: input.id });
        content = messageFor(result.status);
      } else if (command.name === "importer") {
        const result = await importSoloTowerChallengeStarterPack({ guildId: interaction.guild_id });
        content = result.status === "IMPORTED"
          ? "✅ Catalogue prêt : " + result.added + " défis ajoutés, " + result.alreadyPresent + " déjà présents. Une nouvelle importation ne réactive pas les défis désactivés."
          : messageFor(result.status);
      } else if (command.name === "importer-equipe") {
        const result = await importTeamTowerChallengeStarterPack({ guildId: interaction.guild_id });
        content = result.status === "IMPORTED"
          ? "✅ Catalogue de famille prêt : " + result.added + " défis ajoutés, " + result.alreadyPresent + " déjà présents. Aucune annonce n'a été envoyée."
          : messageFor(result.status);
      } else {
        const pageInput = z.object({ page: z.number().int().min(1).max(10000).optional() }).parse(parsedArgs);
        const result = await listSoloTowerChallengeDefinitions({ guildId: interaction.guild_id, page: pageInput.page });
        if (result.status !== "LISTED") content = messageFor(result.status);
        else if (result.total === 0) content = "Le catalogue solo est vide. Ajoute un défi avec /tower-admin ajouter.";
        else if (!result.definitions.length) content = "Aucune entrée sur cette page. Page " + result.page + "/" + Math.ceil(result.total / 12) + ".";
        else content = "🏰 **Catalogue solo — page " + result.page + "/" + Math.ceil(result.total / 12) + " (" + result.total + ")**\n" + result.definitions
          .map(definition => `${definition.id} — ${definition.active ? "actif" : "désactivé"} — +${definition.rewardFloors} étage(s) — ${definition.title.slice(0, 52)}`)
          .join("\n");
      }
    } catch (error) {
      logger.warn("discord-tower-admin", "Échec du traitement Tower.", { task: "runTower", errorType: safeTowerErrorCategory(error) });
    }
    const sent = await editSetupResponse({ applicationId: interaction.application_id, token: interaction.token,
      content: content.slice(0, 1900), deadline: new Date(Date.now() + 10000) });
    if (!sent.ok) logger.error("discord-tower-admin", "Réponse privée non livrée.", { kind: sent.kind });
  } };
}
