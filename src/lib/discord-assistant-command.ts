import { z } from "zod";
import { isAssistantEnabled } from "@/lib/assistant/config";
import { assistantHref } from "@/lib/assistant/links";
import { askAssistant, type AssistantReply } from "@/lib/assistant/service";
import { ASSISTANT_MAX_LENGTH } from "@/lib/assistant/text";
import type { InteractionOutput } from "@/lib/discord-interactions";
import { gameNightUrl } from "@/lib/discord-links";
import { editSetupResponse } from "@/lib/discord-rest";
import { createSessionFromDiscord, describeCreation, resolveSessionContext, sessionWriteEnabled } from "@/lib/discord-session-commands";
import { logger } from "@/lib/logger";
import { formatDateTimeFr, formatDateFr, parseDateAndTime, parseDateOnly } from "@/lib/wallclock";

/**
 * `/assistant demande:…` : le même assistant que la page, visible de son auteur seul. Lecture seule sans `creer: Oui`.
 * Sans cette option, aucune soirée n'est créée ici : la réponse donne un lien vers la page déjà remplie, où la personne confirme avec sa propre session.
 * La demande n'est ni enregistrée ni journalisée.
 */
const EPHEMERAL = 64;
const REPLY_BUDGET_MS = 10_000;
const MAX_CONTENT = 1_900;
const snowflake = z.string().regex(/^[0-9]{16,20}$/);

const inputSchema = z.object({
  type: z.literal(2),
  id: snowflake,
  application_id: snowflake,
  token: z.string().min(1).max(2048),
  guild_id: snowflake.optional(),
  member: z.object({ user: z.object({ id: snowflake, bot: z.literal(false).optional() }) }).optional(),
  data: z.object({
    name: z.literal("assistant"),
    options: z.array(z.union([
      z.object({ name: z.literal("demande"), type: z.literal(3).optional(), value: z.string().max(6000) }),
      z.object({ name: z.literal("creer"), type: z.literal(5).optional(), value: z.boolean() }),
    ])).max(2).optional(),
  }),
});

const quiet = (content: string): InteractionOutput => ({ status: 200, body: { type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } } });
/** Un pseudo ou un nom de jeu ne met rien en forme et ne crée pas de lien. */
const plain = (text: string) => text.replace(/([\\*_~`|>[\]()#])/g, "\\$1");
const linkTo = (path: string, label: string) => { const url = gameNightUrl(path); return url ? `${label} : <${url}>` : `${label} sur GameNight.`; };

export function renderAssistantReply(reply: AssistantReply, communityId: string): string {
  if (reply.kind === "error") return reply.message;
  if (reply.kind === "unknown") return "Je n’ai pas compris. Essaie « à quoi on joue ce soir ? », « soirée Valheim vendredi 21h avec Paul » ou « comment ajouter mes jeux ? ».";
  if (reply.kind === "help") return reply.topics.map(({ title, answer, href, link }) => `**${title}**\n${answer}\n${linkTo(href, link)}`).join("\n\n");
  if (reply.kind === "play") return [
    plain(reply.text),
    ...reply.games.map(({ name, hint }) => `• **${plain(name)}**${hint ? ` (${hint})` : ""}`),
    ...reply.ideas.slice(0, 5).map((idea) => `• ${plain(idea)}`),
    ...(reply.games[0] ? [linkTo(reply.games[0].prepareHref, `Préparer une soirée ${plain(reply.games[0].name)}`)] : []),
  ].join("\n");

  const { draft, game, guests } = reply;
  const when = draft.date && (draft.time ? formatDateTimeFr(parseDateAndTime(draft.date, draft.time)) : formatDateFr(parseDateOnly(draft.date)));
  return [
    "**Soirée à confirmer** (rien n’est encore créé)",
    `Quand : ${when || "à choisir"}`,
    `Jeu : ${game ? plain(game) : "à choisir ou à voter"}`,
    `Invités : ${guests.length ? guests.map(plain).join(", ") : "personne pour l’instant"}`,
    ...draft.questions.slice(0, 5).map(({ text, choices }) => `❓ ${plain(text)}${choices.length ? ` ${choices.map(({ label }) => plain(label)).join(" · ")}` : ""}`),
    ...draft.notes.map((note) => `• ${plain(note)}`),
    linkTo(assistantHref({ ...draft, communityId }), "Corriger et confirmer"),
  ].join("\n");
}

/**
 * R10 « crée une soirée en parlant, sur Discord » : seulement avec `creer: Oui`, et seulement si la phrase ne laisse aucun doute
 * (date, heure, aucune question, aucune remarque). Mêmes droits, quota et interrupteur d’écriture que `/soiree creer`.
 */
async function createFromReply(reply: Extract<AssistantReply, { kind: "session" }>, userId: string, communityId: string, interactionId: string): Promise<string> {
  const { draft, guests } = reply;
  const draftText = () => renderAssistantReply(reply, communityId);
  if (!sessionWriteEnabled()) return `Créer une soirée depuis Discord n’est pas encore ouvert.\n${draftText()}`;
  if (!draft.date || !draft.time || draft.questions.length || draft.notes.length) {
    return `Il me manque une précision, donc je n’ai rien créé. Corrige ta phrase ou utilise le lien.\n${draftText()}`;
  }
  const created = await createSessionFromDiscord({
    userId, communityId, gameQuery: "", gameId: draft.gameId, guestIds: draft.guestIds, dateStr: draft.date, timeStr: draft.time, places: null, interactionId,
  });
  const invited = created.status === "CREATED" && guests.length
    ? `\nInvités : ${guests.map(plain).join(", ")} (ils la voient dans GameNight, aucun message Discord n’est envoyé).` : "";
  return describeCreation(created) + invited;
}

/** Le lien est toujours gardé entier : c'est le reste qu'on raccourcit. */
export function fitContent(content: string, max = MAX_CONTENT): string {
  if (content.length <= max) return content;
  const cut = content.lastIndexOf("\n");
  const last = content.slice(cut);
  return cut < 0 || last.length > max - 100 ? content.slice(0, max) : `${content.slice(0, max - last.length - 1)}…${last}`;
}

/** Exclusivement appelé après la vérification Ed25519 du corps brut. */
export function handleSignedAssistantCommand(body: unknown, timestamp: string | null): InteractionOutput {
  const parsed = inputSchema.safeParse(body);
  const seconds = Number(timestamp);
  if (!parsed.success || !timestamp || !Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300 || parsed.data.application_id !== process.env.DISCORD_CLIENT_ID) return { status: 400 };
  const { id: interactionId, guild_id: guildId, member, token, application_id: applicationId, data } = parsed.data;
  if (!isAssistantEnabled()) return quiet("La commande /assistant n’est pas encore ouverte sur ce serveur.");
  if (!guildId || !member) return quiet("Utilise cette commande dans le serveur de la communauté.");
  const demande = data.options?.find((option) => option.name === "demande");
  const text = typeof demande?.value === "string" ? demande.value : "";
  const create = data.options?.some((option) => option.name === "creer" && option.value === true) ?? false;
  if (text.length > ASSISTANT_MAX_LENGTH) return quiet(`Ta demande est trop longue : ${ASSISTANT_MAX_LENGTH} caractères au maximum.`);

  return {
    status: 200,
    body: { type: 5, data: { flags: EPHEMERAL } },
    runAssistant: async () => {
      let content: string;
      try {
        const context = await resolveSessionContext({ guildId, discordId: member.user.id });
        if (context.status !== "OK") {
          content = "Ton compte n’est pas encore membre de cette communauté GameNight. Connecte-toi une première fois sur le site.";
        } else {
          const reply = await askAssistant({ userId: context.userId, communityId: context.communityId, text });
          content = create && reply.kind === "session"
            ? await createFromReply(reply, context.userId, context.communityId, interactionId)
            : renderAssistantReply(reply, context.communityId);
        }
      } catch (error) {
        logger.warn("discord-assistant", "Échec du traitement /assistant.", { errorType: error instanceof Error ? error.name : "unknown" });
        content = "Je n’ai pas pu répondre. Réessaie dans un instant.";
      }
      const sent = await editSetupResponse({ applicationId, token, content: fitContent(content), deadline: new Date(Date.now() + REPLY_BUDGET_MS) });
      if (!sent.ok) logger.error("discord-assistant", "Réponse privée /assistant non livrée.", { kind: sent.kind });
    },
  };
}
