import { levelProgress } from "@/lib/xp";
import { isCardsCommandEnabled } from "@/lib/discord-cards-command";
import { levelTierLabel } from "@/lib/level-tier-label";
import { teamCapacity } from "@/lib/community-team-command-rules";
import { z } from "zod";
import { isAssistantEnabled } from "@/lib/assistant/config";
import { logger } from "@/lib/logger";
import type { InteractionOutput } from "@/lib/discord-interactions";
import { editSetupResponse } from "@/lib/discord-rest";
import { loadCommunityProfile, type CommunityProfileView } from "@/lib/discord-community-profile";
import { boosterXpBonusEnabled, renderBoosterAdvantages } from "@/lib/boost-perks";
import { readBoosterStatus } from "@/lib/discord-boost";
import type { DiscordMessageEmbed } from "@/lib/discord-rest";
import { badgeLabel } from "@/lib/visible-labels";

/**
 * Commandes Discord de découverte et d'identité, en LECTURE SEULE :
 * - `/aide` : quelles commandes existent, et lesquelles sont réellement
 *   activées (lues sur les mêmes variables que les handlers, jamais recopiées) ;
 * - `/profil` : étage, niveau, rang, XP, badges, jeux et équipes du membre,
 *   tels que GameNight les affiche déjà (aucune donnée privée : ni identifiant
 *   Discord, ni e-mail, ni jeton).
 *
 * Aucune de ces deux commandes n'écrit dans Discord ni en base, ne crée de
 * rôle ni de salon et ne peut accorder de permission administrative.
 * Noms enregistrables : `aide`, `profil` (voir scripts/discord-commands.json).
 */
const EPHEMERAL = 64;
const REPLY_BUDGET_MS = 10_000;
const snowflake = z.string().regex(/^[0-9]{16,20}$/);

const inputSchema = z.object({
  type: z.literal(2),
  id: snowflake,
  application_id: snowflake,
  token: z.string().min(1).max(2048),
  guild_id: snowflake.optional(),
  member: z
    .object({
      user: z.object({ id: snowflake, username: z.string().min(1).max(100), bot: z.literal(false).optional() }).optional(),
    })
    .optional(),
  user: z.object({ id: snowflake }).optional(),
  data: z.object({
    name: z.enum(["aide", "profil", "boost"]),
    options: z.array(z.object({ name: z.string(), type: z.number().optional() })).max(5).optional(),
  }),
});

const quiet = (content: string): InteractionOutput => ({
  status: 200,
  body: { type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } },
});

/** État lu sur les variables réellement utilisées par les handlers. */
export function commandStates(env: NodeJS.ProcessEnv = process.env) {
  return {
    role: env.DISCORD_ROLE_COMMAND_ENABLED === "true",
    tower: env.TOWER_CHALLENGES_ENABLED === "true",
    setup: env.COMMUNITY_SETUP_COMMAND_ENABLED === "true",
    profile: env.DISCORD_PROFILE_COMMAND_ENABLED === "true",
    famille: env.DISCORD_FAMILLE_COMMAND_ENABLED === "true",
    notifs: env.DISCORD_NOTIFS_COMMAND_ENABLED === "true",
    cards: isCardsCommandEnabled(env),
    boost: env.DISCORD_BOOSTER_ENABLED === "true",
    sessions: env.DISCORD_SESSION_COMMAND_ENABLED === "true",
    tournaments: env.DISCORD_TOURNAMENT_COMMAND_ENABLED === "true",
    players: env.DISCORD_PLAYER_COMMAND_ENABLED === "true",
    project: env.DISCORD_PROJECT_COMMAND_ENABLED === "true",
    projectWrite: env.DISCORD_PROJECT_COMMAND_ENABLED === "true" && env.DISCORD_PROJECT_WRITE_ENABLED === "true",
  };
}

const state = (enabled: boolean) => (enabled ? "actif" : "en attente d’activation");

/** Contenu de `/aide` — pur, donc testable sans interaction. */
export function buildHelpContent(env: NodeJS.ProcessEnv = process.env): string {
  const flags = commandStates(env);
  return [
    "🎮 **GameNight — commandes disponibles**",
    "Ces commandes marchent dans tous les salons du serveur. Seules les preuves de défi se postent dans ⚡・épreuves.",
    "**Pour toi**",
    `• \`/aide\` — cette liste.`,
    `• \`/profil\` — ton étage, ton niveau, tes badges et tes familles (${state(flags.profile)}).`,
    `• \`/notifs\` — tes réglages de notifications, affichés et modifiables en privé (${state(flags.notifs)}).`,
    ...(flags.cards ? ["• `/cartes` — ton album de cartes et tes boosters, en privé (actif)."] : []),
    `• \`/role\` — chercher, obtenir ou retirer un rôle de jeu, sans passer par un modérateur (${state(flags.role)}).`,
    `• \`/boost\` — tes avantages de soutien : distinction, halo et +10 % d’XP (${state(flags.boost)}).`,
    `• \`/tower\` — \`defi\`, \`progression\`, \`classement\`, \`vote\`, \`famille\` (${state(flags.tower)}) — dans n’importe quel salon (preuves dans ⚡・épreuves).`,
    "• Preuve Tower : un seul votant distinct de l’auteur suffit (vote de 24 h, prolongé une fois de 24 h sans votant).",
    `• \`/famille\` — \`liste\`, \`moi\`, \`rejoindre\`, \`creer\` (ta famille en un nom, jusqu’à 50 joueurs, un salon privé), \`inviter\` (tes amis reçoivent un message privé Accepter / Refuser), \`quitter\`, \`dissoudre\` (créateur), \`titre\` (créateur, honorifique), \`infos\` (${state(flags.famille)}) ; \`/equipe\` reste l’alias. Selon l’activation des familles sur ton serveur.`,
    `• \`/projet\` — projets de famille : \`liste\`, \`voir\`${flags.projectWrite ? ", `rejoindre`, `quitter`, `recrutement`, `espace`" : ""} (pour créer une famille : \`/famille creer\`) (${flags.project ? (flags.projectWrite ? "actif" : "lecture seule, écriture en attente d’activation") : "en attente d’activation"}).`,
    `• \`/soiree\` — soirées : \`liste\`, \`voir\`, \`creer\`, \`rejoindre\`, \`quitter\` (${state(flags.sessions)}).`,
    `• \`/tournoi\` — tournois : \`liste\`, \`voir\`, \`inscription\`, \`desinscription\`, \`mes-inscriptions\` (${state(flags.tournaments)}).`,
    `• \`/joueurs\` — recherche de partenaires : \`chercher\`, \`annonces\`, \`mes-annonces\`, \`publier\`, \`retirer\` (${state(flags.players)}).`,
    ...(isAssistantEnabled(env) ? ["• `/assistant` : demande un jeu, une soirée ou de l’aide avec une phrase simple. Réponse visible par toi seul."] : []),
    "**Réservé à la modération**",
    `• \`/gamenight setup\` — activer GameNight sur le serveur (${state(flags.setup)}).`,
    "• \`/tower-admin\` — catalogue des défis The Tower et retrait du défi solo d'un joueur.",
    "Une commande marquée « fermé » ne lit ni n’écrit rien : elle explique où agir sur GameNight. Aucune de ces commandes n’est simulée.",
    "Aucune commande ne donne de permission administrative : les rôles créés par GameNight sont toujours sans permission Discord.",
  ].join("\n");
}

function formatNumber(value: number | string): string {
  const numeric = typeof value === "string" ? Number(value) : value;
  return Number.isFinite(numeric) ? numeric.toLocaleString("fr-FR") : String(value);
}

/** Contenu de `/profil` — pur, testable sur une vue factice. */
export function renderProfile(profile: CommunityProfileView): string {
  const lines = [
    `🏰 **${profile.displayName}** · ${profile.communityName}`,
    `${levelTierLabel(profile.level)} (${profile.levelTitle})`,
    `XP communauté : ${formatNumber(profile.xpLifetime)} · encore ${formatNumber(levelProgress(profile.xpLifetime).remaining)} avant le niveau d’XP ${profile.level + 1}`,
  ];
  if (profile.floorsWon !== null) {
    lines.push(`Étages gagnés par les défis : ${formatNumber(profile.floorsWon)}`);
  }
  lines.push(`Badges : ${profile.badges} · Jeux dans ta bibliothèque : ${profile.games}`);
  if (profile.visuals) {
    if (profile.visuals.color) lines.push(`Couleur de profil : ${profile.visuals.color.toUpperCase()}`);
    if (profile.visuals.tags.length) lines.push(`Tags : ${profile.visuals.tags.map((tag) => `#${tag}`).join(" · ")}`);
    const presentation = profile.visuals.presentation;
    const styles = presentation
      ? [presentation.title, presentation.nameFont, presentation.nameStyle, presentation.cardTheme, presentation.frameFx, presentation.bannerFx, presentation.effect, presentation.entrance]
          .filter((item) => item !== null)
          .map((item) => item.name)
      : [];
    if (presentation?.showcase.length) styles.push(...presentation.showcase.map((badge) => badgeLabel(badge.name)));
    if (styles.length) lines.push(`Style et vitrine : ${styles.slice(0, 8).join(" · ")}`);
  }
  if (profile.teams.length === 0) {
    lines.push("Familles : aucune pour le moment.");
  } else {
    lines.push(
      "Familles : " +
        profile.teams
          .map((team) => `**${team.name}** (${team.game})${team.captain ? " · capitaine" : ""} · ${team.members}/${teamCapacity(team.maxMembers)}`)
          .join(" · ")
    );
  }
  return lines.join("\n");
}

function buildProfileEmbeds(profile: CommunityProfileView): DiscordMessageEmbed[] | undefined {
  const visuals = profile.visuals;
  if (!visuals || (!visuals.bannerUrl && !visuals.color && !visuals.tags.length && !visuals.presentation)) return undefined;
  const styles = visuals.presentation
    ? [visuals.presentation.title, visuals.presentation.nameFont, visuals.presentation.nameStyle, visuals.presentation.cardTheme, visuals.presentation.frameFx, visuals.presentation.bannerFx, visuals.presentation.effect, visuals.presentation.entrance]
        .filter((item) => item !== null)
        .map((item) => item.name)
    : [];
  if (visuals.presentation?.showcase.length) styles.push(...visuals.presentation.showcase.map((badge) => badgeLabel(badge.name)));
  const fields: NonNullable<DiscordMessageEmbed["fields"]> = [];
  if (visuals.tags.length) fields.push({ name: "Tags", value: visuals.tags.map((tag) => `#${tag}`).join(" · ").slice(0, 1024) });
  if (styles.length) fields.push({ name: "Styles", value: styles.slice(0, 8).join(" · ").slice(0, 1024) });
  const hex = visuals.color?.slice(1);
  const color = hex ? Number.parseInt(hex, 16) : undefined;
  return [{
    title: `Profil de ${profile.displayName}`.slice(0, 256),
    ...(color === undefined || !Number.isFinite(color) ? {} : { color }),
    ...(fields.length ? { fields } : {}),
    ...(visuals.bannerUrl ? { image: { url: visuals.bannerUrl } } : {}),
  }];
}

/** Exclusivement appelé après la vérification Ed25519 du corps brut. */
export function handleSignedCommunityInteraction(body: unknown, timestamp: string | null): InteractionOutput {
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return { status: 400 };
  const interaction = parsed.data;
  const seconds = Number(timestamp);
  if (
    !timestamp ||
    !Number.isFinite(seconds) ||
    Math.abs(Date.now() / 1000 - seconds) > 300 ||
    interaction.application_id !== process.env.DISCORD_CLIENT_ID
  ) {
    return { status: 400 };
  }
  // Ces commandes ne s'utilisent que dans un serveur : rien de communautaire en MP.
  if (!interaction.guild_id) return quiet("Utilise cette commande dans le serveur de la communauté.");

  if (interaction.data.name === "aide") return quiet(buildHelpContent());

  if (interaction.data.name === "boost") {
    if (process.env.DISCORD_BOOSTER_ENABLED !== "true") {
      return quiet(renderBoosterAdvantages({ active: false, since: null, enabled: false }));
    }
    const boostDiscordId = interaction.member?.user?.id ?? interaction.user?.id;
    if (!boostDiscordId) return { status: 400 };
    const boostGuildId = interaction.guild_id;
    return {
      status: 200,
      body: { type: 5, data: { flags: EPHEMERAL } },
      runCommunity: async () => {
        let content: string;
        try {
          const boost = await readBoosterStatus({ guildId: boostGuildId, discordId: boostDiscordId });
          content =
            boost.status === "UNAVAILABLE"
              ? "Impossible de vérifier ton statut de soutien pour le moment. Réessaie dans un instant."
              : renderBoosterAdvantages({
                  enabled: true,
                  xpBonus: boosterXpBonusEnabled(),
                  active: boost.status === "ACTIVE",
                  since: boost.status === "ACTIVE" ? boost.since : null,
                });
        } catch (error) {
          logger.warn("discord-community", "Échec de la lecture du statut Booster.", {
            errorType: error instanceof Error ? error.name : "unknown",
          });
          content = "Impossible de vérifier ton statut de soutien pour le moment. Réessaie dans un instant.";
        }
        const sent = await editSetupResponse({
          applicationId: interaction.application_id,
          token: interaction.token,
          content: content.slice(0, 1900),
          deadline: new Date(Date.now() + REPLY_BUDGET_MS),
        });
        if (!sent.ok) logger.error("discord-community", "Réponse privée Boost non livrée.", { kind: sent.kind });
      },
    };
  }

  if (process.env.DISCORD_PROFILE_COMMAND_ENABLED !== "true") {
    return quiet("La commande /profil n’est pas encore ouverte sur ce serveur.");
  }
  const discordId = interaction.member?.user?.id ?? interaction.user?.id;
  if (!discordId) return { status: 400 };
  const guildId = interaction.guild_id;

  return {
    status: 200,
    body: { type: 5, data: { flags: EPHEMERAL } },
    runCommunity: async () => {
      let content: string;
      let embeds: DiscordMessageEmbed[] | undefined;
      try {
        const result = await loadCommunityProfile({ guildId, discordId });
        if (result.status === "PROFILE") {
          content = renderProfile(result.profile);
          embeds = buildProfileEmbeds(result.profile);
        } else {
          content = result.status === "NOT_MEMBER"
            ? "Ton compte n’est pas encore membre de cette communauté GameNight. Connecte-toi une première fois sur le site de la communauté, puis réessaie."
            : "Cette demande est invalide. Réessaie depuis le serveur de la communauté.";
        }
      } catch (error) {
        logger.warn("discord-community", "Échec du chargement du profil.", {
          errorType: error instanceof Error ? error.name : "unknown",
        });
        content = "Impossible de lire ton profil pour le moment. Réessaie dans un instant.";
      }
      const sent = await editSetupResponse({
        applicationId: interaction.application_id,
        token: interaction.token,
        content: content.slice(0, 1900),
        embeds,
        deadline: new Date(Date.now() + REPLY_BUDGET_MS),
      });
      if (!sent.ok) logger.error("discord-community", "Réponse privée non livrée.", { kind: sent.kind });
    },
  };
}
