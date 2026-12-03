"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { quickInvitePote } from "@/lib/pote-invites";

/**
 * Invitation directe depuis Potes. Le formulaire ne porte que la soirée et la personne ; le créateur est toujours
 * celui de la session et `quickInvitePote` refait le contrôle d'autorisation (créateur/coorganisateur, même
 * communauté). Retour sur `/potes` uniquement, jamais vers une adresse fournie par le formulaire.
 */
function field(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" && value.length > 0 && value.length <= 64 ? value : null;
}

export async function quickInvitePoteAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const sessionId = field(formData, "sessionId");
  const guestUserId = field(formData, "guestUserId");
  if (!sessionId || !guestUserId) redirect("/potes");
  if (!checkRateLimit(user.id, "poteQuickInvite", { limit: 20, windowMs: 60_000 })) redirect("/potes");
  const result = await quickInvitePote(user.id, sessionId, guestUserId);
  revalidatePath("/potes");
  redirect(result === "invited" ? "/potes?invite=sent" : "/potes");
}
