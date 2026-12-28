"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Tier } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/current-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { trackMissionProgress } from "@/lib/missions/hooks";

const TIERS: Tier[] = ["S", "A", "B", "C", "D"];

/**
 * Appelée depuis `TierlistBoard` (drag & drop, pas un `<form>`) à chaque
 * dépose. `tier` absent/vide = retour en "Non classé" → suppression de la
 * ligne plutôt qu'une 6e valeur d'enum (voir le commentaire sur
 * `TierlistEntry` dans schema.prisma).
 *
 * Limite relevée à 60/min (au lieu des 10/min par défaut, PR "Rate
 * limiting") : un classement complet de bibliothèque par glisser-déposer
 * déclenche légitimement bien plus de 10 dépôts en une minute — ce n'est
 * pas un vecteur de spam comparable à un bouton de vote.
 */
export async function setGameTierAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  if (!checkRateLimit(user.id, "setGameTierAction", { limit: 60 })) return;

  const gameId = String(formData.get("gameId") ?? "");
  if (!gameId) return;

  const tierRaw = String(formData.get("tier") ?? "");
  if (!tierRaw) {
    await prisma.tierlistEntry.deleteMany({ where: { userId: user.id, gameId } });
    revalidatePath("/tierlist");
    revalidatePath("/profil/tierlist");
    return;
  }
  if (!TIERS.includes(tierRaw as Tier)) return;
  const tier = tierRaw as Tier;

  // Création puis changement, chacun atomique : redéposer au même rang ne compte pas pour la mission.
  let { count } = await prisma.tierlistEntry.createMany({ data: [{ userId: user.id, gameId, tier }], skipDuplicates: true });
  if (count === 0) {
    ({ count } = await prisma.tierlistEntry.updateMany({ where: { userId: user.id, gameId, tier: { not: tier } }, data: { tier } }));
  }
  if (count > 0) {
    const communityId = await writeCommunityIdForUser(user.id);
    if (communityId !== null) await trackMissionProgress("tierlist-ranked", user.id, communityId, "TIERLIST_RANKED", 1);
  }

  revalidatePath("/tierlist");
  revalidatePath("/profil/tierlist");
}
