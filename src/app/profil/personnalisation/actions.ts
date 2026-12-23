"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { PROFILE_KIND_FIELD } from "@/lib/profile-cosmetics";
import { isV6Enabled } from "@/lib/v6";
import { saveCustomization, setEffectsPreference, type SaveCustomizationInput } from "@/lib/profile-customization";

/** V6 : la personnalisation est dans la boutique. */
const base = () => (isV6Enabled() ? "/profil/boutique" : "/profil/personnalisation");

function refresh() {
  revalidatePath("/profil");
  revalidatePath(base());
  revalidatePath("/potes", "layout");
}

/**
 * Enregistre tous les choix du formulaire : un champ vide retire l'élément, la vitrine est validée côté serveur.
 * `only` (boutique V6) : un seul choix change, un champ de `PROFILE_KIND_FIELD` ou `showcase` ; les autres ne sont ni lus ni écrits.
 */
export async function saveCustomizationAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "saveCustomization")) redirect(`${base()}?status=busy`);
  const communityId = await writeCommunityIdForUser(user.id);
  if (!communityId) redirect(`${base()}?status=no_community`);

  const input: SaveCustomizationInput = {};
  const only = formData.get("only");
  const fields = Object.values(PROFILE_KIND_FIELD).filter((field) => only === null || only === field);
  if (only !== null && only !== "showcase" && fields.length === 0) redirect(`${base()}?status=invalid`);
  for (const field of fields) {
    input[field] = String(formData.get(field) ?? "") || null;
  }
  if (only === null || only === "showcase") input.showcaseBadgeIds = formData.getAll("showcase").map(String);

  const status = await saveCustomization(user.id, communityId, input);
  refresh();
  redirect(`${base()}?status=${status}`);
}

/** Préférence du spectateur : voir ou non les effets animés des profils (en plus de prefers-reduced-motion). */
export async function setEffectsPreferenceAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "setEffectsPreference")) redirect(`${base()}?status=busy`);
  const status = await setEffectsPreference(user.id, formData.get("effects") === "on");
  refresh();
  redirect(`${base()}?status=${status === "saved" ? "effects_saved" : "disabled"}`);
}
