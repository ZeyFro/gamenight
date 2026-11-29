import { z } from "zod";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { editSetupResponse } from "@/lib/discord-rest";
import { parsePodiumButtonId } from "@/lib/tower-season-announce-rules";
import { decideTowerSeasonAnnouncement, type TowerSeasonDecisionResult } from "@/lib/tower-season-announce";

/**
 * Boutons « Approuver » / « Refuser » du MP de proposition d'annonce d'un podium (C050, PR 2). Signature déjà vérifiée par
 * `handleDiscordInteraction`. Aucun accès SQL ni Discord avant l'ACK (`type: 6`, mise à jour différée du message) ; la
 * décision est prise ensuite, puis le message du MP est remplacé par le résultat, SANS boutons (un second clic est
 * impossible ; un rejeu signé est de toute façon refusé par la décision elle-même).
 */
const schema = z.object({
  type: z.literal(3),
  id: z.string().regex(/^\d+$/),
  application_id: z.string().regex(/^\d+$/),
  token: z.string().min(1),
  user: z.object({ id: z.string().regex(/^\d+$/) }).optional(),
  member: z.object({ user: z.object({ id: z.string().regex(/^\d+$/) }).optional() }).optional(),
  data: z.object({ custom_id: z.string(), component_type: z.literal(2) }),
});

export const DECISION_MESSAGES: Record<TowerSeasonDecisionResult, string> = {
  approved: "✅ Annonce approuvée : publication dans ⭐・hall-of-fame et rôle Champion de saison en cours.",
  refused: "Refusé : rien ne sera publié pour ce podium.",
  already_decided: "Ce podium a déjà été décidé : rien n'a changé.",
  forbidden: "Seul l'approbateur désigné peut décider de cette annonce.",
  unavailable: "L'annonce des podiums n'est pas activée pour le moment : rien n'a été publié.",
  not_found: "Ce podium est introuvable : rien n'a été publié.",
};

export async function handleSignedTowerSeasonInteraction(json: unknown, timestamp: string | null) {
  const parsed = schema.safeParse(json);
  const stamp = Number(timestamp);
  if (!parsed.success || !Number.isFinite(stamp) || Math.abs(Date.now() / 1000 - stamp) > 300) return { status: 400 };
  const interaction = parsed.data;
  if (interaction.application_id !== process.env.DISCORD_CLIENT_ID) return { status: 400 };
  const button = parsePodiumButtonId(interaction.data.custom_id);
  const clickerDiscordId = interaction.user?.id ?? interaction.member?.user?.id;
  if (!button || !clickerDiscordId) return { status: 400 };
  const { application_id: applicationId, token } = interaction;
  return {
    status: 200,
    body: { type: 6 },
    runRsvp: async () => {
      let content: string;
      try {
        const result = await decideTowerSeasonAnnouncement({
          decision: button.decision, communityId: button.communityId, seasonStartAt: button.seasonStartAt, clickerDiscordId,
        });
        content = DECISION_MESSAGES[result];
        // Un clic d'un autre compte ne retire pas les boutons de l'approbateur.
        if (result === "forbidden") {
          const sent = await editSetupResponse({ applicationId, token, content, deadline: new Date(Date.now() + 10_000) });
          if (!sent.ok) logger.error("tower:annonce-podium", "Réponse non livrée.", { kind: sent.kind });
          return;
        }
      } catch (error) {
        persistServerError("tower:annonce-podium", error, { route: "discord/interactions" });
        logger.error("tower:annonce-podium", error, { decision: button.decision });
        content = "La décision n'a pas pu être enregistrée. Réessaie dans un instant : rien n'a été publié.";
        const sent = await editSetupResponse({ applicationId, token, content, deadline: new Date(Date.now() + 10_000) });
        if (!sent.ok) logger.error("tower:annonce-podium", "Réponse non livrée.", { kind: sent.kind });
        return;
      }
      const sent = await editSetupResponse({ applicationId, token, content, components: [], deadline: new Date(Date.now() + 10_000) });
      if (!sent.ok) logger.error("tower:annonce-podium", "Réponse non livrée.", { kind: sent.kind });
    },
  };
}
