"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isIdeaBoxEnabled } from "@/lib/idea-box/config";
import { DAILY_IDEA_LIMIT } from "@/lib/idea-box/rules";
import { createIdea, deleteIdea, setIdeaHidden, setIdeaStatus, setIdeaSupport, updateIdea, type IdeaMember } from "@/lib/idea-box/service";
import { runMemberAction, type ActionResult } from "@/lib/session-member";

/** Actions de la boîte à idées. Toutes les règles (auteur, admin, quota, serveur) sont dans `service.ts` ; les actes d'admin y sont journalisés. */

const REFUSALS = {
  disabled: "La boîte à idées n’est pas ouverte.",
  not_member: "Tu dois être membre actif de ce serveur.",
  invalid: "Vérifie les textes : ils sont vides ou trop longs.",
  daily_limit: `Tu as déjà proposé ${DAILY_IDEA_LIMIT} idées aujourd’hui. Reviens demain !`,
  not_editable: "Cette idée ne peut plus être modifiée ni supprimée.",
  not_found: "Cette idée n’existe plus.",
  own_idea: "Tu ne peux pas soutenir ta propre idée.",
  forbidden: "Cette action est réservée aux admins.",
} as const;

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const text = z.string().max(5_000);

async function run<I>(name: string, schema: z.ZodType<I>, input: unknown, work: (member: IdeaMember, input: I) => Promise<string | { id: string }>, refresh = true): Promise<ActionResult<object>> {
  const result = await runMemberAction<I, object>({ name, enabled: isIdeaBoxEnabled(), schema, input }, async (member, data) => {
    const answer = await work(member, data);
    return typeof answer === "string" && Object.hasOwn(REFUSALS, answer)
      ? { ok: false as const, error: REFUSALS[answer as keyof typeof REFUSALS] }
      : { ok: true as const };
  });
  if (result.ok && refresh) revalidatePath("/idees");
  return result;
}

export async function createIdeaAction(title: string, body: string) {
  return run("ideaWrite", z.object({ title: text, body: text }), { title, body }, (member, data) => createIdea(member, data.title, data.body));
}

export async function updateIdeaAction(ideaId: string, title: string, body: string) {
  return run("ideaWrite", z.object({ ideaId: id, title: text, body: text }), { ideaId, title, body }, (member, data) => updateIdea(member, data.ideaId, data.title, data.body));
}

export async function deleteIdeaAction(ideaId: string) {
  return run("ideaWrite", id, ideaId, deleteIdea);
}

/** Sans rafraîchir la liste : l'idée ne saute pas de place sous le doigt. Le classement se met à jour à la visite suivante. */
export async function supportIdeaAction(ideaId: string, supported: boolean) {
  return run("ideaSupport", z.object({ ideaId: id, supported: z.boolean() }), { ideaId, supported }, (member, data) => setIdeaSupport(member, data.ideaId, data.supported), false);
}

export async function setIdeaStatusAction(ideaId: string, status: string, reason: string) {
  return run("ideaAdmin", z.object({ ideaId: id, status: z.string().max(20), reason: text }), { ideaId, status, reason }, (member, data) => setIdeaStatus(member, data.ideaId, data.status, data.reason));
}

export async function setIdeaHiddenAction(ideaId: string, hidden: boolean) {
  return run("ideaAdmin", z.object({ ideaId: id, hidden: z.boolean() }), { ideaId, hidden }, (member, data) => setIdeaHidden(member, data.ideaId, data.hidden));
}
