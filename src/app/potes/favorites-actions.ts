"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { addPoteFavorite, removePoteFavorite } from "@/lib/pote-favorites";
import { isPoteFavoritesEnabled } from "@/lib/pote-favorites-rules";

/**
 * Actions des favoris de Potes. L'utilisateur est toujours celui de la session ; seul l'identifiant de la cible est
 * lu du formulaire. Aucune notification, aucune demande d'ami, aucun changement de permission.
 */
function field(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" && value.length > 0 && value.length <= 64 ? value : null;
}

export async function addPoteFavoriteAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const target = field(formData, "targetId");
  if (!isPoteFavoritesEnabled() || !target) redirect("/potes");
  if (!checkRateLimit(user.id, "poteFavorite", { limit: 30, windowMs: 60_000 })) redirect("/potes");
  await addPoteFavorite(user.id, target);
  revalidatePath("/potes");
  redirect("/potes");
}

export async function removePoteFavoriteAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const target = field(formData, "targetId");
  if (!isPoteFavoritesEnabled() || !target) redirect("/potes");
  if (!checkRateLimit(user.id, "poteFavorite", { limit: 30, windowMs: 60_000 })) redirect("/potes");
  await removePoteFavorite(user.id, target);
  revalidatePath("/potes");
  redirect("/potes");
}
