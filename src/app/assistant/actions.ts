"use server";

import { getCurrentUser } from "@/lib/current-user";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { askAssistant, type AssistantReply } from "@/lib/assistant/service";

/** Lecture seule : rien n'est créé ni conservé. La soirée se crée ensuite par le formulaire habituel, après confirmation. */
export async function askAssistantAction(text: unknown): Promise<AssistantReply> {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) return { kind: "error", message: "Reconnecte-toi pour utiliser l’assistant." };
  return askAssistant({ userId: user.id, communityId: await resolveActiveCommunityId(user.id), text: typeof text === "string" ? text : "" });
}
