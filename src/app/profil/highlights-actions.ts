"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { SHOWCASE_MAX, SHOWCASE_MIN } from "@/lib/profile-cosmetics";
import { clearProfileStatus, saveFeaturedBadges, saveProfileStatus } from "@/lib/profile-highlights";
import { STATUS_MAX } from "@/lib/profile-highlights-rules";
import { checkRateLimit } from "@/lib/rate-limit";

export type HighlightResult = { ok: boolean; message: string; text?: string };

const MESSAGES = {
  saved: "Enregistré.",
  cleared: "Statut effacé.",
  disabled: "Cette fonction n’est pas disponible.",
  not_member: "Tu n’es plus membre de ce serveur.",
  busy: "Tu vas trop vite, réessaie dans une minute.",
  empty: "Écris quelque chose avant d’enregistrer.",
  too_long: `Ton statut dépasse ${STATUS_MAX} caractères.`,
  link: "Les liens ne sont pas autorisés.",
  mention: "Les mentions (@) ne sont pas autorisées.",
  duration: "Choisis une durée dans la liste.",
  too_few: `Choisis au moins ${SHOWCASE_MIN} badges, ou aucun.`,
  too_many: `Tu peux mettre ${SHOWCASE_MAX} badges en avant au plus.`,
  invalid: "Ce choix contient un badge que tu n’as pas.",
};

async function run(action: string, write: (userId: string) => Promise<keyof typeof MESSAGES>): Promise<HighlightResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Reconnecte-toi pour continuer." };
  const status = checkRateLimit(user.id, action) ? await write(user.id) : "busy";
  const ok = status === "saved" || status === "cleared";
  if (ok) {
    revalidatePath("/profil");
    revalidatePath("/potes", "layout");
  }
  return { ok, message: MESSAGES[status] };
}

export async function saveStatusAction(_: HighlightResult | null, formData: FormData): Promise<HighlightResult> {
  // Le texte saisi repart avec la réponse : un refus ne vide pas le champ.
  const text = String(formData.get("text") ?? "");
  if (formData.get("intent") === "clear") return run("profileStatus", clearProfileStatus);
  return { ...(await run("profileStatus", (userId) => saveProfileStatus(userId, text, formData.get("duration")))), text };
}

export async function saveFeaturedAction(_: HighlightResult | null, formData: FormData): Promise<HighlightResult> {
  return run("featuredBadges", (userId) => saveFeaturedBadges(userId, formData.getAll("badge").map(String)));
}
