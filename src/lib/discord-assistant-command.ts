import { z } from "zod";
import { isAssistantEnabled } from "@/lib/assistant/config";
import { assistantHref } from "@/lib/assistant/links";
import { askAssistant, type AssistantReply } from "@/lib/assistant/service";
import { ASSISTANT_MAX_LENGTH } from "@/lib/assistant/text";
import type { InteractionOutput } from "@/lib/discord-interactions";
import { gameNightUrl } from "@/lib/discord-links";
import { editSetupResponse } from "@/lib/discord-rest";
import { resolveSessionContext } from "@/lib/discord-session-commands";
import { logger } from "@/lib/logger";
import { formatDateTimeFr, formatDateFr, parseDateAndTime, parseDateOnly } from "@/lib/wallclock";

/**
 * `/assistant demande:…` : le même assistant que la page, en LECTURE SEULE et visible de son auteur seul.
 * Une soirée n'est jamais créée ici : la réponse donne un lien vers la page déjà remplie, où la personne confirme avec sa propre session.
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
    options: z.array(z.object({ name: z.literal("demande"), type: z.literal(3).optional(), value: z.string().max(6000) })).max(1).optional(),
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
  const { guild_id: guildId, member, token, application_id: applicationId, data } = parsed.data;
  if (!isAssistantEnabled()) return quiet("La commande /assistant n’est pas encore ouverte sur ce serveur.");
  if (!guildId || !member) return quiet("Utilise cette commande dans le serveur de la communauté.");
  const text = data.options?.[0]?.value ?? "";
  if (text.length > ASSISTANT_MAX_LENGTH) return quiet(`Ta demande est trop longue : ${ASSISTANT_MAX_LENGTH} caractères au maximum.`);

  return {
    status: 200,
    body: { type: 5, data: { flags: EPHEMERAL } },
    runAssistant: async () => {
      let content: string;
      try {
        const context = await resolveSessionContext({ guildId, discordId: member.user.id });
        content = context.status === "OK"
          ? renderAssistantReply(await askAssistant({ userId: context.userId, communityId: context.communityId, text }), context.communityId)
          : "Ton compte n’est pas encore membre de cette communauté GameNight. Connecte-toi une première fois sur le site.";
      } catch (error) {
        logger.warn("discord-assistant", "Échec du traitement /assistant.", { errorType: error instanceof Error ? error.name : "unknown" });
        content = "Je n’ai pas pu répondre. Réessaie dans un instant.";
      }
      const sent = await editSetupResponse({ applicationId, token, content: fitContent(content), deadline: new Date(Date.now() + REPLY_BUDGET_MS) });
      if (!sent.ok) logger.error("discord-assistant", "Réponse privée /assistant non livrée.", { kind: sent.kind });
    },
  };
}
