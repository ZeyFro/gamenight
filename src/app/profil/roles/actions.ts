"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { applyGameRoleChoices, type SaveGameRolesResult } from "@/lib/discord-game-roles";

export type SaveGameRolesState = SaveGameRolesResult | null;

/**
 * Enregistre les rôles de jeu cochés. L'identité vient UNIQUEMENT de la session (`getCurrentUser` appelle `auth()`) :
 * aucun identifiant de membre n'est lu du formulaire. Les identifiants de rôle reçus sont revérifiés contre la liste
 * blanche recalculée côté serveur (`applyGameRoleChoices`).
 */
export async function saveGameRolesAction(_previous: SaveGameRolesState, formData: FormData): Promise<SaveGameRolesState> {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) return { ok: false, error: "Connecte-toi pour choisir tes rôles de jeu." };
  const ids = (name: string) => formData.getAll(name).filter((value): value is string => typeof value === "string");
  const result = await applyGameRoleChoices({ userId: user.id, listedIds: ids("listed"), checkedIds: ids("role") });
  if (result.ok) revalidatePath("/profil/roles");
  return result;
}
