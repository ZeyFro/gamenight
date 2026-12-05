"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { checkAdminGameRoleIds } from "@/lib/discord-game-roles";
import { recordSensitiveOperation } from "@/lib/sensitive-operation-log";

/** Retour d'action : code court dans l'URL (`?r=`), affiché par la page. Aucun texte saisi n'est journalisé. */
async function logged(adminId: string, communityId: string | null, code: string): Promise<never> {
  await recordSensitiveOperation({ actorId: adminId, action: "admin.game_roles", communityId, outcome: code });
  revalidatePath("/admin/roles-de-jeu");
  redirect(`/admin/roles-de-jeu?${communityId ? `c=${encodeURIComponent(communityId)}&` : ""}r=${code}`);
}

/**
 * Choisit quels rôles Discord EXISTANTS sont proposés comme « rôles de jeu » (liste vide = repli sur le séparateur
 * « ━━ JEUX ━━ »). Aucun rôle n'est créé. Côté serveur, chaque identifiant est revérifié contre les rôles réels du
 * serveur : un rôle inexistant, géré par une intégration, porteur d'une permission, staff / prestige / booster ou
 * séparateur fait refuser TOUT l'enregistrement (rien n'est écrit).
 */
export async function saveGameRoleListAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  if (!admin) redirect("/");
  const rawCommunityId = formData.get("communityId");
  const communityId = typeof rawCommunityId === "string" && rawCommunityId.length > 0 && rawCommunityId.length <= 191 ? rawCommunityId : null;
  if (!checkRateLimit(admin.id, "saveGameRoleList")) await logged(admin.id, communityId, "rate");
  if (!communityId) await logged(admin.id, null, "invalid");

  const ids = [...new Set(formData.getAll("role").filter((value): value is string => typeof value === "string"))];
  if (ids.length > 60 || ids.some((id) => !/^\d{16,20}$/.test(id))) await logged(admin.id, communityId, "invalid");

  const community = await prisma.community.findFirst({
    where: { id: communityId!, status: "ACTIVE", discordGuildId: { not: null } },
    select: { id: true, discordGuildId: true },
  });
  if (!community?.discordGuildId) await logged(admin.id, communityId, "unavailable");

  if (ids.length > 0) {
    const verdict = await checkAdminGameRoleIds(community!.discordGuildId!, ids);
    if (verdict !== "ok") await logged(admin.id, communityId, verdict);
  }

  await prisma.community.update({ where: { id: community!.id }, data: { gameRoleIds: ids } });
  await logged(admin.id, communityId, ids.length > 0 ? "saved" : "reset");
}
