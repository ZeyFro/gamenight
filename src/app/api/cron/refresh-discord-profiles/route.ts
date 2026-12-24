import { NextResponse, after } from "next/server";
import { refreshAllDiscordProfiles } from "@/lib/discord-profile";
import { refreshCommunityGuildIdentities } from "@/lib/community-guild-identity";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { verifyCronRequest } from "@/lib/cron-auth";

/**
 * Fix bug remonté : les avatars/pseudos Discord ne se mettaient à jour
 * qu'à une reconnexion complète — le rafraîchissement passif dans
 * `src/auth.ts` (callback `jwt`, toutes les 12h) dépend du jeton OAuth
 * individuel de chaque user, qui expire au bout de ~1h sans jamais se
 * renouveler tout seul côté client. Cette route, appelée par un cron
 * externe toutes les heures, rafraîchit TOUT LE MONDE indépendamment de
 * toute session active — même mécanisme de protection (`CRON_SECRET`)
 * que les autres crons du projet.
 *
 * Fix bug remonté (round 3) : l'approche "jeton du bot" seule ne
 * fonctionnait pas de façon fiable — `refreshAllDiscordProfiles`
 * (`src/lib/discord-profile.ts`) privilégie désormais les VRAIS jetons
 * OAuth de chaque user (persistés en base à chaque vraie reconnexion,
 * voir `auth.ts`), avec le bot en repli uniquement pour les users pas
 * encore reconnectés depuis ce déploiement. Voir docs/COMMUNITY_ROLLOUT.md pour le détail
 * du diagnostic et le rollout progressif (les jetons OAuth ne se peuplent
 * qu'à la prochaine vraie reconnexion de chaque utilisateur).
 */
// Boucle HTTP sur tous les comptes, bornée par `PROFILE_REFRESH_BUDGET_MS` (240 s) : 202 + `after()`
// (cron-job.org coupe à 30 s), résultat dans les logs.
export const maxDuration = 300;
// A07 : relève de l'icône/nom du serveur Discord, bornée et indépendante du rafraîchissement des profils.
const GUILD_IDENTITY_BUDGET_MS = 10_000;

export async function GET(request: Request) {
  // Premier log AVANT toute condition — si cette ligne n'apparaît jamais
  // dans les Vercel Logs pour un run donné, la requête cron-job.org
  // n'atteint pas ce handler du tout (mauvaise URL/domaine de preview au
  // lieu de prod, etc.) ; si elle apparaît mais rien après, la cause est
  // dans ce handler — voir aussi le JSON de réponse, qui porte la cause
  // exacte (`bot.botTokenConfigured`, `bot.error`) sans dépendre des
  // Vercel Logs.
  logger.info("cron:refresh-discord-profiles", "Handler appelé.");

  const auth = verifyCronRequest(request);
  if (!auth.ok) {
    if (auth.status === 503) {
      logger.error(
        "cron:refresh-discord-profiles",
        "CRON_SECRET non configurée — route désactivée."
      );
      return NextResponse.json({ error: "not_configured" }, { status: 503 });
    }
    logger.warn("cron:refresh-discord-profiles", "Authorization manquante/invalide — 401.");
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  after(async () => {
    const startedAt = Date.now();
    logger.info("cron:refresh-discord-profiles", "Rafraîchissement début.");
    try {
      const result = await refreshAllDiscordProfiles();
      logger.info(
        "cron:refresh-discord-profiles",
        `fin durée=${Date.now() - startedAt} ms. OAuth : ${result.oauth.updated}/${result.oauth.checked} mis à jour (${result.oauth.skipped} sans jeton, ${result.oauth.failed} échec(s)). Bot (repli) : ${result.bot.updated}/${result.bot.checked} mis à jour.`,
        result
      );
    } catch (error) {
      persistServerError("cron:refresh-discord-profiles", error, { route: "cron:refresh-discord-profiles" });
      logger.error("cron:refresh-discord-profiles", error, { durationMs: Date.now() - startedAt });
    }

    // A07 (constat du 03/12/2026) : l'icône du serveur n'était lue qu'au provisionnement. Cette passe
    // horaire, qui parle déjà à Discord, relit le nom et l'icône de chaque communauté active et n'écrit
    // que s'ils ont changé. Un échec ici ne doit jamais empêcher le rafraîchissement des profils ci-dessus.
    try {
      const identity = await refreshCommunityGuildIdentities({ deadline: new Date(Date.now() + GUILD_IDENTITY_BUDGET_MS) });
      logger.info(
        "cron:refresh-discord-profiles",
        `icônes de serveur : ${identity.updated} mis à jour sur ${identity.checked} lu(s), ${identity.failed} échec(s).`,
        { checked: identity.checked, updated: identity.updated, failed: identity.failed }
      );
    } catch (error) {
      persistServerError("cron:refresh-discord-profiles", error, { route: "cron/refresh-discord-profiles", code: "guild-identity" });
      logger.error("cron:refresh-discord-profiles", error, { code: "guild-identity" });
    }
  });

  return NextResponse.json({ status: "accepted" }, { status: 202 });
}
