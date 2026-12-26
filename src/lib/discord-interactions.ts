import { z } from "zod";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { verifyDiscordSignature } from "@/lib/discord-signature";
import { setupCommunityFromGuild } from "@/lib/community-setup";
import { editSetupResponse } from "@/lib/discord-rest";
import { parseSessionRsvpId } from "@/lib/session-rsvp-components";
import { respondToSessionRsvp } from "@/lib/discord-session-rsvp";
import { parseInstantSessionRsvpId } from "@/lib/instant-session-rsvp-components";
import { respondToInstantSessionRsvp } from "@/lib/discord-instant-session-rsvp";
import { parseTournamentRsvpId } from "@/lib/tournament-rsvp-components";
import { respondToTournamentRsvp } from "@/lib/discord-tournament-rsvp";
import { isReadOnlyMode, READ_ONLY_MESSAGE } from "@/lib/read-only";

/**
 * Multi-communautés, PR6 — endpoint d'interactions Discord
 * (`POST /api/discord/interactions`), commande `/gamenight setup`. Route
 * PUBLIQUE : seule la signature Ed25519 l'authentifie (fail-closed : clé
 * absente = 503, signature invalide = 401, avant tout parsing). Le PING de
 * validation de l'URL est toujours acquitté (sinon le portail refuse d'enregistrer
 * l'URL) ; la commande elle-même n'agit que si `COMMUNITY_SETUP_COMMAND_ENABLED`
 * vaut exactement `true`. Discord exige une réponse en moins de 3 s.
 *
 * `default_member_permissions` n'est qu'un réglage d'affichage modifiable par les
 * admins du serveur : la permission `MANAGE_GUILD` (ou `ADMINISTRATOR`) est donc
 * revérifiée ici, sur `member.permissions` du payload signé.
 */

const MANAGE_GUILD = BigInt(0x20);
const ADMINISTRATOR = BigInt(0x8);
const EPHEMERAL = 64;

const interactionSchema = z.object({
  type: z.number(),
  id: z.string().optional(),
  application_id: z.string().optional(),
  token: z.string().optional(),
  guild_id: z.string().optional(),
  channel_id: z.string().optional(),
  user: z.object({ id: z.string() }).optional(),
  message: z.object({ id: z.string() }).optional(),
  member: z
    .object({
      permissions: z.string().optional(),
      user: z.object({ id: z.string().optional() }).optional(),
    })
    .optional(),
  data: z
    .object({
      name: z.string().optional(),
      custom_id: z.string().optional(),
      component_type: z.number().optional(),
      options: z.array(z.object({ name: z.string(), type: z.number().optional() })).optional(),
    })
    .optional(),
});

export interface InteractionInput {
  rawBody: string;
  signature: string | null;
  timestamp: string | null;
}

export interface InteractionOutput {
  status: number;
  body?: unknown;
  runSetup?: () => Promise<void>;
  runRsvp?: () => Promise<void>;
  runTower?: () => Promise<void>;
  runTeam?: () => Promise<void>;
  runRole?: () => Promise<void>;
  runCommunity?: () => Promise<void>;
  runSession?: () => Promise<void>;
  runTournament?: () => Promise<void>;
  runPlayers?: () => Promise<void>;
  runReport?: () => Promise<void>;
  runNotifs?: () => Promise<void>;
  runAssistant?: () => Promise<void>;
  runCards?: () => Promise<void>;
}

const reply = (content: string): InteractionOutput => ({
  status: 200,
  body: { type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } },
});

function canManageGuild(permissions: string | undefined): boolean {
  if (!permissions || !/^\d+$/.test(permissions)) return false;
  return (BigInt(permissions) & (MANAGE_GUILD | ADMINISTRATOR)) !== BigInt(0);
}

export async function handleDiscordInteraction(input: InteractionInput): Promise<InteractionOutput> {
  const publicKeyHex = process.env.DISCORD_APP_PUBLIC_KEY?.trim();
  if (!publicKeyHex) {
    logger.error("discord-interactions", "DISCORD_APP_PUBLIC_KEY non configurée — route désactivée.");
    return { status: 503 };
  }
  if (
    !verifyDiscordSignature({
      publicKeyHex,
      signatureHex: input.signature,
      timestamp: input.timestamp,
      rawBody: input.rawBody,
    })
  ) {
    logger.warn("discord-interactions", "Signature invalide — 401.");
    return { status: 401 };
  }

  let json: unknown;
  try {
    json = JSON.parse(input.rawBody);
  } catch {
    return { status: 400 };
  }
  const parsed = interactionSchema.safeParse(json);
  if (!parsed.success) return { status: 400 };
  const interaction = parsed.data;

  if (interaction.type === 1) return { status: 200, body: { type: 1 } };
  // Pause (H03) : aucune commande ni aucun bouton n'est traité, réponse privée immédiate.
  if (isReadOnlyMode()) return interaction.type === 4 ? { status: 200, body: { type: 8, data: { choices: [] } } } : reply(READ_ONLY_MESSAGE);

  if (interaction.type === 4) {
    // Autocomplétion (/tournoi, /soiree) : adaptateur isolé, aucune écriture.
    const { handleSignedAutocomplete } = await import("@/lib/discord-autocomplete");
    return handleSignedAutocomplete(json, input.timestamp);
  }
  if (interaction.type === 2 && interaction.data?.name === "Signaler") {
    // Commande contextuelle « Signaler » (message, type 3) : ticket privé staff, aucune sanction.
    const { handleSignedReportInteraction } = await import("@/lib/discord-report-command");
    return handleSignedReportInteraction(json, input.timestamp);
  }
  if (interaction.type === 2 && interaction.data?.name === "tower-admin") {
    const { handleSignedTowerAdminInteraction } = await import("@/lib/discord-tower-admin");
    return handleSignedTowerAdminInteraction(json, input.timestamp);
  }
  if (
    interaction.type === 2 &&
    (interaction.data?.name === "aide" || interaction.data?.name === "profil" || interaction.data?.name === "boost")
  ) {
    // /aide, /profil et /boost : lecture seule, aucune ressource Discord créée.
    const { handleSignedCommunityInteraction } = await import("@/lib/discord-community-commands");
    return handleSignedCommunityInteraction(json, input.timestamp);
  }
  if (interaction.type === 2 && interaction.data?.name === "notifs") {
    // /notifs : réglages de notifications existants du site, réponse privée.
    const { handleSignedNotifsCommand } = await import("@/lib/discord-notifs-command");
    return handleSignedNotifsCommand(json, input.timestamp);
  }
  if (interaction.type === 2 && interaction.data?.name === "assistant") {
    // /assistant : lecture seule, réponse privée ; une soirée se confirme sur le site.
    const { handleSignedAssistantCommand } = await import("@/lib/discord-assistant-command");
    return handleSignedAssistantCommand(json, input.timestamp);
  }
  if (interaction.type === 2 && interaction.data?.name === "cartes") {
    // /cartes : album et boosters du joueur, réponse privée, lecture seule.
    const { handleSignedCardsCommand } = await import("@/lib/discord-cards-command");
    return handleSignedCardsCommand(json, input.timestamp);
  }
  if (interaction.type === 2 && interaction.data?.name === "tournoi") {
    // /tournoi : lecture seule sur les tournois de la communauté.
    const { handleSignedTournamentInteraction } = await import("@/lib/discord-tournament-commands");
    return handleSignedTournamentInteraction(json, input.timestamp);
  }
  if (interaction.type === 2 && interaction.data?.name === "soiree") {
    // /soiree : soirées GameNight existantes (Session/SessionInvite), aucun second système.
    const { handleSignedSessionInteraction } = await import("@/lib/discord-session-commands");
    return handleSignedSessionInteraction(json, input.timestamp);
  }
  if (interaction.type === 2 && interaction.data?.name === "role") {
    // /role : attribution libre-service des rôles de jeu + synchro du profil.
    // Handler isolé (aucun accès Discord avant l'ACK, cf. discord-role-command).
    const { handleSignedRoleInteraction } = await import("@/lib/discord-role-command");
    return handleSignedRoleInteraction(json, input.timestamp);
  }
  if (interaction.type === 2 && interaction.data?.name === "joueurs") {
    // /joueurs : annonces de la page /joueurs (PlayerClassified), aucun second modèle.
    const { handleSignedPlayerInteraction } = await import("@/lib/discord-player-commands");
    return handleSignedPlayerInteraction(json, input.timestamp);
  }
  if (interaction.data?.custom_id?.startsWith("gn:tower:") || (interaction.type === 2 && interaction.data?.name === "tower")) {
    const { handleSignedTowerInteraction } = await import("@/lib/discord-tower-challenges");
    return handleSignedTowerInteraction(json, input.timestamp);
  }
  if (interaction.type === 3 && interaction.data?.custom_id?.startsWith("gn:welcome:")) {
    const stamp = Number(input.timestamp);
    if (!Number.isFinite(stamp) || Math.abs(Date.now() / 1000 - stamp) > 300 ||
        interaction.application_id !== process.env.DISCORD_CLIENT_ID ||
        interaction.guild_id !== process.env.TOWER_DISCORD_GUILD_ID ||
        interaction.channel_id !== process.env.TOWER_DISCORD_WELCOME_CHANNEL_ID) return { status: 400 };
    if (process.env.TOWER_ONBOARDING_PANEL_ENABLED !== "true") return reply("Ce panneau n'est pas encore activé.");
    const { welcomeActionUrl } = await import("@/lib/tower-onboarding-panel");
    const url = welcomeActionUrl(interaction.data.custom_id.slice("gn:welcome:".length));
    return url ? reply("Ouvre GameNight : " + url) : { status: 400 };
  }
  if (interaction.type === 3 && interaction.data?.custom_id?.startsWith("gn:hof:")) {
    // Approbation de l'annonce d'un podium de saison (MP à l'approbateur, C050) : décision après l'ACK.
    const { handleSignedTowerSeasonInteraction } = await import("@/lib/tower-season-announce-interaction");
    return handleSignedTowerSeasonInteraction(json, input.timestamp);
  }
  if (interaction.type === 3 && interaction.data?.custom_id?.startsWith("gn:notifs:")) {
    // Boutons /notifs et bouton « Régler mes notifications » du message d'accueil.
    const { handleSignedNotifsComponent } = await import("@/lib/discord-notifs-command");
    return handleSignedNotifsComponent(json, input.timestamp);
  }
  if (interaction.type === 3 && interaction.data?.custom_id?.startsWith("gn:equipe:")) {
    // Boutons de /equipe (invitation Accepter / Refuser, confirmation de dissolution) : l'identité est celle de la personne qui clique.
    const { handleSignedTeamComponent } = await import("@/lib/discord-team-components");
    return handleSignedTeamComponent(json, input.timestamp);
  }
  if (interaction.type === 3 && interaction.data?.custom_id?.startsWith("gn:listing:")) {
    // Boutons d'une annonce de joueur : réponse privée, aucune écriture.
    const { parsePlayerListingComponent } = await import("@/lib/discord-player-listing-components");
    const listingComponent = parsePlayerListingComponent(interaction.data.custom_id);
    const listingStamp = Number(input.timestamp);
    const applicationId = interaction.application_id;
    const token = interaction.token;
    const discordId = interaction.guild_id ? interaction.member?.user?.id : interaction.user?.id;
    const { id, channel_id: channelId } = interaction;
    if (
      !listingComponent ||
      interaction.data?.component_type !== 2 ||
      !applicationId ||
      applicationId !== process.env.DISCORD_CLIENT_ID ||
      !token ||
      !id ||
      !discordId ||
      !channelId ||
      !interaction.guild_id ||
      ![applicationId, id, discordId, channelId, interaction.guild_id].every((value) => /^\d+$/.test(value)) ||
      !Number.isFinite(listingStamp) ||
      Math.abs(Date.now() / 1000 - listingStamp) > 300
    ) {
      return { status: 400 };
    }
    return {
      status: 200,
      body: { type: 5, data: { flags: EPHEMERAL } },
      runRsvp: async () => {
        let content: string;
        try {
          const { respondToListingInteraction } = await import("@/lib/discord-player-listing-rsvp");
          content = await respondToListingInteraction(listingComponent.kind, listingComponent.listingId, {
            interactionId: id,
            discordId,
            guildId: interaction.guild_id!,
            channelId,
          });
        } catch (error) {
          persistServerError("discord-listing", error, { route: "discord/interactions" });
          logger.error("discord-listing", error, { customId: interaction.data?.custom_id });
          content = "Ta demande n’a pas pu être traitée. Réessaie dans un instant.";
        }
        const sent = await editSetupResponse({ applicationId, token, content, deadline: new Date(Date.now() + 10_000) });
        if (!sent.ok) logger.error("discord-listing", "Réponse privée non livrée.", { kind: sent.kind });
      },
    };
  }
  if (interaction.type === 3) {
    const customId = interaction.data?.custom_id ?? "";
    const rsvp = parseSessionRsvpId(customId);
    const instantRsvp = parseInstantSessionRsvpId(customId);
    const tournamentRsvp = parseTournamentRsvpId(customId);
    const resolvedRsvp = rsvp ?? instantRsvp;
    const isInstantRsvp = !rsvp && Boolean(instantRsvp);
    const applicationId = interaction.application_id;
    const token = interaction.token;
    const discordId = interaction.guild_id ? interaction.member?.user?.id : interaction.user?.id;
    const { id, channel_id: channelId } = interaction;
    const messageId = interaction.message?.id;
    // La signature seule n'expire pas : un corps signé ancien n'est jamais rejoué.
    const timestamp = Number(input.timestamp);
    if ((!resolvedRsvp && !tournamentRsvp) || interaction.data?.component_type !== 2 || !applicationId || applicationId !== process.env.DISCORD_CLIENT_ID || !token || !id || !discordId || !channelId || !messageId || ![applicationId, id, discordId, channelId, messageId].every(value => /^\d+$/.test(value)) || (interaction.guild_id !== undefined && !/^\d+$/.test(interaction.guild_id)) || !Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300) return { status: 400 };
    if ((isInstantRsvp || tournamentRsvp) && !interaction.guild_id) return { status: 400 };
    // Aucun accès SQL/Discord avant l'ACK : réponse privée en < 3 s.
    return { status: 200, body: { type: 5, data: { flags: EPHEMERAL } }, runRsvp: async () => {
      let content: string;
      try {
        const origin = { interactionId: id, discordId, guildId: interaction.guild_id, channelId, messageId };
        content = tournamentRsvp
          ? await respondToTournamentRsvp(tournamentRsvp.tournamentId, origin, tournamentRsvp.kind)
          : isInstantRsvp
            ? await respondToInstantSessionRsvp(resolvedRsvp!.sessionId, resolvedRsvp!.kind, origin)
            : await respondToSessionRsvp(resolvedRsvp!.sessionId, resolvedRsvp!.kind, origin);
      } catch (error) {
        persistServerError("discord-rsvp", error, { route: "discord/interactions" });
        logger.error("discord-rsvp", error, { customId });
        content = "Ta réponse n’a pas pu être confirmée. Vérifie ton inscription dans GameNight, puis réessaie si nécessaire.";
      }
      const sent = await editSetupResponse({ applicationId, token, content, deadline: new Date(Date.now() + 10_000) });
      if (!sent.ok) logger.error("discord-rsvp", "Confirmation Discord non livrée ; consulter GameNight avant de réessayer.", { kind: sent.kind });
    } };
  }
  if (interaction.type !== 2) return { status: 400 };
  // Même règle que pour les boutons RSVP : la signature seule n'expire pas, un corps signé ancien n'est jamais rejoué.
  const commandTimestamp = Number(input.timestamp);
  if (!Number.isFinite(commandTimestamp) || Math.abs(Date.now() / 1000 - commandTimestamp) > 300) return { status: 400 };

  if (interaction.data?.name === "famille" || interaction.data?.name === "equipe") {
    // `/famille` (nouvelle commande, derrière DISCORD_FAMILLE_COMMAND_ENABLED) ; `/equipe` reste l'alias.
    const { handleSignedTeamCommand } = await import("@/lib/discord-team-command");
    return handleSignedTeamCommand(json);
  }
  if (interaction.data?.name === "projet") {
    // Façade « projet » sur les mêmes familles et services que /famille ; réponse différée par `runTeam`.
    const { handleSignedProjectCommand } = await import("@/lib/discord-project-command");
    return handleSignedProjectCommand(json);
  }

  if (interaction.data?.name !== "gamenight" || interaction.data.options?.[0]?.name !== "setup") {
    return reply("Commande inconnue.");
  }
  if (process.env.COMMUNITY_SETUP_COMMAND_ENABLED !== "true") {
    return reply("La configuration par commande n'est pas activée pour le moment.");
  }

  const guildId = interaction.guild_id;
  const invokerId = interaction.member?.user?.id;
  if (!guildId || !/^\d+$/.test(guildId) || !invokerId || !/^\d+$/.test(invokerId)) {
    return reply("Cette commande s'utilise dans un serveur.");
  }
  if (!canManageGuild(interaction.member?.permissions)) {
    return reply("Il faut la permission « Gérer le serveur » pour configurer GameNight.");
  }

  const applicationId = interaction.application_id;
  const token = interaction.token;
  if (!applicationId || !/^\d+$/.test(applicationId) || !token) return { status: 400 };
  // ACK within Discord's 3 s window; the route runs this with Next after().
  return {
    status: 200,
    body: { type: 5, data: { flags: EPHEMERAL } },
    runSetup: async () => {
      let content: string;
      try {
        const result = await setupCommunityFromGuild(guildId, invokerId);
        logger.info("discord-interactions", `/gamenight setup traité (${result.action}).`, { communityId: result.communityId });
        if (result.action === "activated") {
          content = "✅ Ce serveur est activé et ses salons sont configurés : les membres peuvent se connecter à GameNight.";
        } else if (result.action === "already_active") {
          content = "✅ Ce serveur est déjà activé ; les noms et la configuration des salons sont à jour.";
        } else if (result.action === "incomplete" || result.action === "in_progress") {
          content = result.message ?? "Installation incomplète. Relance /gamenight setup.";
        } else {
          content = "Ce serveur ne peut pas être activé (suspendu ou archivé). Contacte un admin GameNight.";
        }
      } catch (error) {
        persistServerError("discord-interactions", error, { route: "discord/interactions" });
        logger.error("discord-interactions", error, { guildId });
        content = "Une erreur est survenue. Les salons déjà créés sont conservés ; relance /gamenight setup.";
      }
      const sent = await editSetupResponse({ applicationId, token, content, deadline: new Date(Date.now() + 10_000) });
      if (!sent.ok) logger.error("discord-interactions", "Réponse de setup non livrée.", { guildId, kind: sent.kind });
    },
  };
}
