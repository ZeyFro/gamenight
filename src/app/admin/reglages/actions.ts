"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { revokeAdminAccess } from "@/lib/admin-revocation";
import { requireAdmin } from "@/lib/admin";
import { RATE_LIMIT_ERROR_KEY } from "@/lib/rate-limit";
import { checkSharedRateLimit } from "@/lib/shared-rate-limit";
import { triggerGlobalRelogin } from "@/lib/force-relogin";
import { logger } from "@/lib/logger";
import type { ActionFormResult } from "@/components/ActionForm";
import { recordSensitiveOperation } from "@/lib/sensitive-operation-log";

/**
 * Reconnexion forcée globale (voir `src/lib/force-relogin.ts`) — action très
 * peu fréquente et à fort impact (déconnecte tout le monde + notif Discord
 * publique), donc rate limit nettement plus strict que la limite par défaut
 * (10/60s) : la confirmation dans `ForceReloginCard` protège déjà des clics
 * accidentels, cette limite protège d'un spam volontaire du bouton.
 *
 * Bug remonté ("rien ne semble se passer" après le clic) : cette action est
 * invoquée via `ActionForm`, qui n'a pas de try/catch autour de l'appel —
 * une exception Prisma non catchée ici deviendrait un rejet de promesse
 * silencieux dans la transition React (aucun toast, aucun message). D'où
 * le try/catch explicite ci-dessous, qui renvoie un échec normal au lieu
 * de laisser fuiter l'exception. Pas de `redirect()` ici : `ActionForm`
 * n'est volontairement pas prévu pour des actions qui redirigent (voir son
 * commentaire) — l'éjection immédiate de l'admin qui clique est gérée
 * côté client par `ForceReloginCard` (`router.push` dans `onSuccess`),
 * indépendante de `revalidatePath` ci-dessous (qui ne sert qu'à rafraîchir
 * l'affichage "dernier déclenchement" pour les autres admins).
 */
export async function forceReloginAction(): Promise<ActionFormResult> {
  const user = await requireAdmin();
  if (!user) return { ok: false, error: "unauthorized" };
  if (!(await checkSharedRateLimit(user.id, "forceRelogin", { limit: 1, windowMs: 10 * 60_000 }))) {
    return { ok: false, error: RATE_LIMIT_ERROR_KEY };
  }

  try {
    await triggerGlobalRelogin();
  } catch (error) {
    logger.error("force-relogin", error, { userId: user.id });
    await recordSensitiveOperation({ actorId: user.id, action: "auth.force_relogin", outcome: "server_error" });
    return { ok: false, error: "server_error" };
  }
  await recordSensitiveOperation({ actorId: user.id, action: "auth.force_relogin", outcome: "ok" });

  revalidatePath("/admin");
  return { ok: true };
}

/**
 * Révocation d'un administrateur (docs/REVOCATION_ADMIN.md) : rôle retiré en base, sessions du compte coupées, liste de secours
 * `ADMIN_DISCORD_IDS` neutralisée pour ce compte. Le marqueur « ok » est écrit dans la transaction par `revokeAdminAccess` ;
 * ici seuls les refus sont journalisés.
 */
export async function revokeAdminAction(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  if (!admin) redirect("/");
  if (!(await checkSharedRateLimit(admin.id, "revokeAdmin", { limit: 5, windowMs: 10 * 60_000 }))) {
    redirect("/admin?tab=reglages&revoke=rate");
  }
  const code = await revokeAdminAccess(admin.id, formData.get("discordId"));
  if (code !== "ok") {
    await recordSensitiveOperation({ actorId: admin.id, action: "admin.revoke", outcome: code });
  }
  revalidatePath("/admin");
  redirect(`/admin?tab=reglages&revoke=${code}`);
}
