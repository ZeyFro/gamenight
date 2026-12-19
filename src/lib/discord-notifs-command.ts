import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { editSetupResponse, type DiscordActionRow } from "@/lib/discord-rest";
import { checkRateLimit, RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import type { InteractionOutput } from "@/lib/discord-interactions";
import {
  AVAILABLE_NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_DETAILS,
  getUserNotificationPreferences,
  isAvailableNotificationCategory,
  setOwnNotificationPreference,
  type AvailableNotificationCategory,
} from "@/lib/notification-preferences";
import {
  availableChannelsForCategory,
  isAvailableNotificationChannel,
  isCoveredNotificationChannel,
  setOwnNotificationChannelPreference,
  type AvailableNotificationChannel,
} from "@/lib/notification-channel-preferences";

/**
 * R07 — commande `/notifs` (réponse privée) et bouton « Régler mes
 * notifications » du panneau d'accueil.
 *
 * Réutilise EXACTEMENT les réglages du site : `UserNotificationPreference`
 * (`setOwnNotificationPreference`, qui synchronise aussi `silenceReminders`
 * pour SESSION) et `UserNotificationChannelPreference`. Aucune table, aucune
 * migration, aucun second système de notifications.
 *
 * Interrupteur `DISCORD_NOTIFS_COMMAND_ENABLED`, OFF par défaut (seule la
 * valeur exacte `true` l'allume) : éteint, ni la commande ni les boutons ne
 * lisent ou n'écrivent quoi que ce soit.
 */
const EPHEMERAL = 64;
const REPLY_BUDGET_MS = 10_000;
const MAX_CONTENT = 1_900;
const snowflake = z.string().regex(/^[0-9]{16,20}$/);

export type NotifsView = "categories" | "channels";

export type NotifsPanel = {
  categories: Record<AvailableNotificationCategory, boolean>;
  channelPreferences: Array<{
    category: AvailableNotificationCategory;
    channel: AvailableNotificationChannel;
    enabled: boolean;
  }>;
};

export function isNotifsCommandEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DISCORD_NOTIFS_COMMAND_ENABLED === "true";
}

const categoryState = (enabled: boolean) => (enabled ? "activé ✅" : "coupé ❌");
const categoryShortLabel: Record<AvailableNotificationCategory, string> = {
  SESSION: "Soirées",
  ROULETTE: "Roulettes",
  TOURNAMENT: "Tournois",
  INSTANT_SESSION: "Jouer maintenant",
  REWARD: "Récompenses",
};
const CHANNEL_NAMES: Record<AvailableNotificationChannel, { label: string; short: string }> = {
  IN_APP: { label: "Dans GameNight", short: "GameNight" },
  WEB_PUSH: { label: "Notification push", short: "Push" },
  DISCORD_DM: { label: "Message privé Discord", short: "MP Discord" },
  DISCORD_MENTION: { label: "Mention dans un salon", short: "Mention" },
};

const quiet = (content: string): InteractionOutput => ({
  status: 200,
  body: { type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } },
});

export type NotifsContext =
  | { status: "OK"; userId: string; communityId: string; communityName: string; panel: NotifsPanel }
  | { status: "NOT_MEMBER" }
  | { status: "INVALID" };

/**
 * Même porte communautaire que les autres commandes : serveur ACTIVE,
 * compte Discord lié et Membership ACTIVE. La réponse « pas membre » est la
 * même pour un serveur inconnu et un non-membre (aucune fuite).
 */
export async function resolveNotifsContext(input: {
  guildId: string;
  discordId: string;
}): Promise<NotifsContext> {
  const parsed = z.object({ guildId: snowflake, discordId: snowflake }).safeParse(input);
  if (!parsed.success) return { status: "INVALID" };
  const community = await prisma.community.findFirst({
    where: { discordGuildId: parsed.data.guildId, status: "ACTIVE" },
    select: { id: true, name: true },
  });
  if (!community) return { status: "NOT_MEMBER" };
  const user = await prisma.user.findUnique({
    where: { discordId: parsed.data.discordId },
    select: {
      id: true,
      silenceReminders: true,
      notificationPreferences: { select: { category: true, enabled: true } },
      notificationChannelPreferences: { select: { category: true, channel: true, enabled: true } },
    },
  });
  if (!user) return { status: "NOT_MEMBER" };
  const membership = await prisma.membership.findUnique({
    where: { communityId_userId: { communityId: community.id, userId: user.id } },
    select: { status: true },
  });
  if (membership?.status !== "ACTIVE") return { status: "NOT_MEMBER" };
  return {
    status: "OK",
    userId: user.id,
    communityId: community.id,
    communityName: community.name,
    panel: {
      categories: await getUserNotificationPreferences(user),
      channelPreferences: user.notificationChannelPreferences.filter(
        (preference): preference is NotifsPanel["channelPreferences"][number] =>
          isAvailableNotificationCategory(preference.category) &&
          isAvailableNotificationChannel(preference.channel) &&
          isCoveredNotificationChannel(preference.category, preference.channel)
      ),
    },
  };
}

function storedChannelEnabled(panel: NotifsPanel, category: AvailableNotificationCategory, channel: AvailableNotificationChannel): boolean {
  return panel.channelPreferences.find((preference) => preference.category === category && preference.channel === channel)?.enabled ?? true;
}

/** État affiché d'un canal : une catégorie coupée coupe tous ses canaux. */
function effectiveChannelEnabled(panel: NotifsPanel, category: AvailableNotificationCategory, channel: AvailableNotificationChannel): boolean {
  return panel.categories[category] && storedChannelEnabled(panel, category, channel);
}

/** Contenu texte du panneau — pur, testable sans interaction. */
export function renderNotifsPanel(panel: NotifsPanel, view: NotifsView = "categories", notice?: string): string {
  const lines: string[] = [];
  if (notice) lines.push(notice);
  if (view === "categories") {
    lines.push("🔔 **Tes notifications — GameNight**");
    lines.push("État de chaque catégorie : activé ✅ ou coupé ❌. Clique un bouton pour basculer.");
    for (const category of AVAILABLE_NOTIFICATION_CATEGORIES) {
      const details = NOTIFICATION_CATEGORY_DETAILS[category];
      lines.push(`• **${details.label}** : ${categoryState(panel.categories[category])} — ${details.description}`);
    }
    lines.push("Ce sont les mêmes réglages que sur GameNight (Profil → Paramètres). Une catégorie coupée coupe ses MP Discord, ses mentions et ses notifications dans l’application.");
  } else {
    lines.push("🔔 **Tes notifications — Canaux**");
    lines.push("Chaque canal reste activé par défaut ; une catégorie coupée coupe tous ses canaux. État : activé ✅ ou coupé ❌.");
    for (const category of AVAILABLE_NOTIFICATION_CATEGORIES) {
      const states = availableChannelsForCategory(category).map(
        (channel) => `${CHANNEL_NAMES[channel].label} ${categoryState(effectiveChannelEnabled(panel, category, channel))}`
      );
      lines.push(`• **${NOTIFICATION_CATEGORY_DETAILS[category].label}** : ${states.join(" · ")}`);
    }
  }
  return lines.join("\n").slice(0, MAX_CONTENT);
}

/** Boutons du panneau — état écrit dans le libellé (« activé ✅ / coupé ❌ »). */
export function notifsComponents(panel: NotifsPanel, view: NotifsView = "categories"): DiscordActionRow[] {
  if (view === "categories") {
    return [
      {
        type: 1,
        components: AVAILABLE_NOTIFICATION_CATEGORIES.map((category) => ({
          type: 2 as const,
          style: panel.categories[category] ? (3 as const) : (2 as const),
          label: `${NOTIFICATION_CATEGORY_DETAILS[category].label} : ${categoryState(panel.categories[category])}`,
          custom_id: `gn:notifs:cat:${category}`,
        })),
      },
      {
        type: 1,
        components: [{ type: 2, style: 2, label: "Canaux par catégorie", custom_id: "gn:notifs:view:channels" }],
      },
    ];
  }

  const rows: DiscordActionRow[] = [];
  let current: DiscordActionRow["components"] = [];
  const flush = () => {
    if (current.length) rows.push({ type: 1, components: current });
    current = [];
  };
  for (const category of AVAILABLE_NOTIFICATION_CATEGORIES) {
    for (const channel of availableChannelsForCategory(category)) {
      if (current.length === 5) flush();
      const enabled = effectiveChannelEnabled(panel, category, channel);
      const categoryEnabled = panel.categories[category];
      current.push({
        type: 2,
        style: enabled ? 3 : 2,
        label: `${categoryShortLabel[category]} · ${CHANNEL_NAMES[channel].short} : ${categoryState(enabled)}`,
        custom_id: `gn:notifs:channel:${category}:${channel}`,
        ...(categoryEnabled ? {} : { disabled: true }),
      });
    }
  }
  if (current.length === 5) flush();
  current.push({ type: 2, style: 2, label: "← Catégories", custom_id: "gn:notifs:view:categories" });
  flush();
  return rows;
}

export type NotifsComponentAction =
  | { kind: "open" }
  | { kind: "view"; view: NotifsView }
  | { kind: "toggle-category"; category: AvailableNotificationCategory }
  | { kind: "toggle-channel"; category: AvailableNotificationCategory; channel: AvailableNotificationChannel };

export function parseNotifsCustomId(customId: string): NotifsComponentAction | null {
  if (customId === "gn:notifs:open") return { kind: "open" };
  if (customId === "gn:notifs:view:categories") return { kind: "view", view: "categories" };
  if (customId === "gn:notifs:view:channels") return { kind: "view", view: "channels" };
  const categoryMatch = /^gn:notifs:cat:([A-Z_]+)$/.exec(customId);
  if (categoryMatch && isAvailableNotificationCategory(categoryMatch[1])) {
    return { kind: "toggle-category", category: categoryMatch[1] };
  }
  const channelMatch = /^gn:notifs:channel:([A-Z_]+):([A-Z_]+)$/.exec(customId);
  if (
    channelMatch &&
    isAvailableNotificationCategory(channelMatch[1]) &&
    isAvailableNotificationChannel(channelMatch[2]) &&
    isCoveredNotificationChannel(channelMatch[1], channelMatch[2])
  ) {
    return { kind: "toggle-channel", category: channelMatch[1], channel: channelMatch[2] };
  }
  return null;
}

function freshInteraction(applicationId: string, timestamp: string | null): boolean {
  const seconds = Number(timestamp);
  return (
    Boolean(timestamp) &&
    Number.isFinite(seconds) &&
    Math.abs(Date.now() / 1000 - seconds) <= 300 &&
    applicationId === process.env.DISCORD_CLIENT_ID
  );
}

const commandSchema = z.object({
  type: z.literal(2),
  id: snowflake,
  application_id: snowflake,
  token: z.string().min(1).max(2048),
  guild_id: snowflake.optional(),
  member: z.object({ user: z.object({ id: snowflake }).optional() }).optional(),
  user: z.object({ id: snowflake }).optional(),
  data: z.object({ name: z.literal("notifs") }),
});

const componentSchema = z.object({
  type: z.literal(3),
  id: snowflake,
  application_id: snowflake,
  token: z.string().min(1).max(2048),
  guild_id: snowflake.optional(),
  member: z.object({ user: z.object({ id: snowflake }).optional() }).optional(),
  user: z.object({ id: snowflake }).optional(),
  data: z.object({ custom_id: z.string().max(100), component_type: z.literal(2) }),
});

const NOT_MEMBER_MESSAGE =
  "Ton compte n’est pas encore membre de cette communauté GameNight. Connecte-toi une première fois sur le site de la communauté, puis réessaie.";
const INVALID_MESSAGE = "Cette demande est invalide. Réessaie depuis le serveur de la communauté.";
const DISABLED_MESSAGE = "La commande /notifs n’est pas encore ouverte sur ce serveur.";
const READ_ERROR_MESSAGE = "Impossible de lire tes réglages de notifications pour le moment. Réessaie dans un instant.";
const WRITE_ERROR_MESSAGE = "Impossible d’enregistrer ce réglage pour le moment. Réessaie dans un instant.";

/** Commande `/notifs` — réponse privée, différée après l'ACK Discord. */
export function handleSignedNotifsCommand(body: unknown, timestamp: string | null): InteractionOutput {
  const parsed = commandSchema.safeParse(body);
  if (!parsed.success) return { status: 400 };
  const interaction = parsed.data;
  if (!freshInteraction(interaction.application_id, timestamp)) return { status: 400 };
  if (!interaction.guild_id) return quiet("Utilise cette commande dans le serveur de la communauté.");
  if (!isNotifsCommandEnabled()) return quiet(DISABLED_MESSAGE);
  const discordId = interaction.member?.user?.id ?? interaction.user?.id;
  if (!discordId) return { status: 400 };
  const guildId = interaction.guild_id;

  return {
    status: 200,
    body: { type: 5, data: { flags: EPHEMERAL } },
    runNotifs: async () => {
      let content: string;
      let components: DiscordActionRow[] | undefined;
      try {
        const context = await resolveNotifsContext({ guildId, discordId });
        if (context.status === "OK") {
          content = renderNotifsPanel(context.panel, "categories");
          components = notifsComponents(context.panel, "categories");
        } else {
          content = context.status === "NOT_MEMBER" ? NOT_MEMBER_MESSAGE : INVALID_MESSAGE;
        }
      } catch (error) {
        logger.warn("discord-notifs", "Échec de la lecture des réglages de notifications.", {
          errorType: error instanceof Error ? error.name : "unknown",
        });
        content = READ_ERROR_MESSAGE;
      }
      const sent = await editSetupResponse({
        applicationId: interaction.application_id,
        token: interaction.token,
        content,
        ...(components ? { components } : {}),
        deadline: new Date(Date.now() + REPLY_BUDGET_MS),
      });
      if (!sent.ok) logger.error("discord-notifs", "Réponse privée /notifs non livrée.", { kind: sent.kind });
    },
  };
}

/**
 * Boutons `gn:notifs:*` : ouvrir le panneau depuis le message d'accueil
 * (nouvelle réponse privée) ou basculer un réglage dans le panneau éphémère
 * (mise à jour du message d'origine via `@original`).
 */
export function handleSignedNotifsComponent(body: unknown, timestamp: string | null): InteractionOutput {
  const parsed = componentSchema.safeParse(body);
  if (!parsed.success) return { status: 400 };
  const interaction = parsed.data;
  if (!freshInteraction(interaction.application_id, timestamp)) return { status: 400 };
  const action = parseNotifsCustomId(interaction.data.custom_id);
  if (!action) return { status: 400 };
  if (!interaction.guild_id) return quiet("Utilise cette commande dans le serveur de la communauté.");
  if (!isNotifsCommandEnabled()) return quiet(DISABLED_MESSAGE);
  const discordId = interaction.member?.user?.id ?? interaction.user?.id;
  if (!discordId) return { status: 400 };
  const guildId = interaction.guild_id;
  const isOpenFromWelcome = action.kind === "open";

  return {
    status: 200,
    // « open » vient d'un message public : il crée une réponse privée (type 5).
    // Les autres boutons vivent dans le message éphémère : mise à jour différée (type 6).
    body: isOpenFromWelcome ? { type: 5, data: { flags: EPHEMERAL } } : { type: 6 },
    runNotifs: async () => {
      let content: string;
      let components: DiscordActionRow[] | undefined;
      try {
        const context = await resolveNotifsContext({ guildId, discordId });
        if (context.status !== "OK") {
          content = context.status === "NOT_MEMBER" ? NOT_MEMBER_MESSAGE : INVALID_MESSAGE;
        } else if (action.kind === "toggle-category" || action.kind === "toggle-channel") {
          const view: NotifsView = action.kind === "toggle-category" ? "categories" : "channels";
          if (!checkRateLimit(discordId, "discord-notifs-toggle", { limit: 20, windowMs: 60_000 })) {
            content = renderNotifsPanel(context.panel, view, RATE_LIMIT_MESSAGE);
            components = notifsComponents(context.panel, view);
          } else {
            if (action.kind === "toggle-category") {
              await setOwnNotificationPreference(context.userId, action.category, !context.panel.categories[action.category]);
            } else {
              await setOwnNotificationChannelPreference(
                context.userId,
                action.category,
                action.channel,
                !storedChannelEnabled(context.panel, action.category, action.channel)
              );
            }
            // Relecture après écriture : la réponse affiche l'état réellement enregistré.
            const updated = await resolveNotifsContext({ guildId, discordId });
            if (updated.status !== "OK") {
              content = READ_ERROR_MESSAGE;
            } else {
              content = renderNotifsPanel(updated.panel, view, "✅ Réglage enregistré.");
              components = notifsComponents(updated.panel, view);
            }
          }
        } else {
          const view = action.kind === "view" ? action.view : "categories";
          content = renderNotifsPanel(context.panel, view);
          components = notifsComponents(context.panel, view);
        }
      } catch (error) {
        logger.warn("discord-notifs", "Échec de la mise à jour d’un réglage de notifications.", {
          errorType: error instanceof Error ? error.name : "unknown",
        });
        content = WRITE_ERROR_MESSAGE;
      }
      const sent = await editSetupResponse({
        applicationId: interaction.application_id,
        token: interaction.token,
        content,
        ...(components ? { components } : {}),
        deadline: new Date(Date.now() + REPLY_BUDGET_MS),
      });
      if (!sent.ok) logger.error("discord-notifs", "Mise à jour du panneau /notifs non livrée.", { kind: sent.kind });
    },
  };
}
