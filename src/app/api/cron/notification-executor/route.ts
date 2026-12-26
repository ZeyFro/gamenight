import { randomUUID } from "crypto";
import { NextResponse, after } from "next/server";
import { isVercelPreview } from "@/lib/preview-safety";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { verifyCronRequest } from "@/lib/cron-auth";
import { runExecutorBatch } from "@/lib/notification-executor";
import { DISPATCH_RESOLVER } from "@/lib/notification-dispatch";
import { isTowerCosmeticsEnabled } from "@/lib/tower-cosmetics-flag";
import { isSeasonPassEnabled } from "@/lib/season-pass/config";
import { isExclusiveUnlockEnabled } from "@/lib/tcg/exclusive-unlocks";

/**
 * `maxDuration` EXPLICITE de 60s, volontairement plus bas que le défaut
 * Vercel (300s sur Hobby avec Fluid compute, qui est aussi le maximum) —
 * même convention que les routes cron courtes de ce dépôt (voir
 * `src/app/api/cron/reminders/route.ts`). `runExecutorBatch` s'arrête
 * elle-même bien avant (`DEFAULT_BATCH_BUDGET_MS`, 50s), cette valeur est
 * le filet de sécurité de la route, pas le mécanisme d'arrêt normal.
 */
export const maxDuration = 60;

/**
 * Route cron dédiée à l'exécuteur de notifications (PR 3/N) — relie les
 * fondations de livraison (#95) au client Discord REST (#96). STRICTEMENT
 * DÉSACTIVÉE PAR DÉFAUT : sans `NOTIFICATION_EXECUTOR_ENABLED=true`, cette
 * route ne réclame AUCUNE livraison, ne consomme AUCUNE tentative et
 * n'effectue AUCUN appel Discord — elle répond juste `{enabled:false}`
 * après authentification. Depuis le chantier annonces Discord bot
 * (session-announce.ts), un vrai producteur métier EST branché (`DISPATCH_RESOLVER`
 * ci-dessus, catégorie SESSION) — mais reste sans AUCUN effet tant que
 * `DISCORD_BOT_SESSION_ANNOUNCE_ENABLED`/`DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED`
 * n'est pas ÉGALEMENT activé pour sa catégorie (verrous indépendants PAR
 * CATÉGORIE) et tant qu'aucune livraison de cette catégorie n'existe
 * (rien ne les enqueue tant que le flag catégorie reste désactivé). Toute
 * autre catégorie continue de retomber sur `NOT_CONFIGURED_RESOLVER`, qui
 * refuse systématiquement.
 *
 * Authentification identique aux autres routes cron de ce dépôt
 * (`verifyCronRequest` — `CRON_SECRET` absente → 503 route désactivée,
 * en-tête absent/incorrect → 401). Cette route ne fournit AUCUN moyen
 * d'envoyer un message arbitraire ou de choisir librement un
 * destinataire : elle ne fait que réclamer/traiter les livraisons déjà
 * persistées par un futur code métier, jamais un paramètre venant de la
 * requête.
 *
 * Ne modifie pas `/api/cron/close-sessions` ni aucune route existante.
 * Aucun cron externe n'est configuré par cette PR, aucune variable n'est
 * définie sur Vercel — voir docs/COMMUNITY_ROLLOUT.md pour la procédure d'activation
 * future (documentée, pas exécutée).
 */
export async function GET(request: Request) {
  logger.info("cron:notification-executor", "Handler appelé.");

  const auth = verifyCronRequest(request);
  if (!auth.ok) {
    if (auth.status === 503) {
      logger.error("cron:notification-executor", "CRON_SECRET non configurée — route désactivée.");
    }
    return NextResponse.json(
      { error: auth.status === 503 ? "not_configured" : "unauthorized" },
      { status: auth.status }
    );
  }

  if (isVercelPreview()) {
    return NextResponse.json({ error: "preview_disabled" }, { status: 503 });
  }

  const enabled = process.env.NOTIFICATION_EXECUTOR_ENABLED === "true";
  if (!enabled) {
    // Aucun claim, aucune consommation de tentative, aucun appel Discord —
    // on s'arrête ici, avant même `runExecutorBatch`.
    return NextResponse.json({ enabled: false, processed: 0 });
  }

  // cron-job.org coupe à 30 s : le lot (budget 50 s) tourne dans `after()`, la
  // route répond 202. Résultat dans les logs (`début` sans `fin` = coupure plateforme).
  const owner = `cron:${randomUUID()}`;
  after(async () => {
    const startedAt = Date.now();
    logger.info("cron:notification-executor", "Batch début.", { owner });
    try {
      const towerEnabled = process.env.TOWER_CHALLENGES_ENABLED === "true";
      if (towerEnabled) {
        try {
          const { settleDueTowerChallenges } = await import("@/lib/tower-challenges");
          const tower = await settleDueTowerChallenges(new Date(startedAt + 15000));
          logger.info("cron:notification-executor", "Clôture Tower.", tower);
        } catch (error) {
          persistServerError("cron:tower", error, { route: "cron/notification-executor" });
          logger.error("cron:tower", error, { owner });
        }
      }
      if (towerEnabled && process.env.TOWER_SEASON_AWARDS_ENABLED === "true") {
        try {
          const { awardTowerSeasonTitles } = await import("@/lib/tower-season-awards");
          const awards = await awardTowerSeasonTitles(new Date(), new Date(startedAt + 25000));
          logger.info("cron:notification-executor", "Distinctions de saison Tower.", awards);
          // Annonce du podium et rôle Champion (C050) : proposition par MP à l'approbateur seulement ; rien n'est publié sans son accord.
          if (process.env.TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED === "true") {
            const { proposeTowerSeasonAnnouncements, sweepExpiredChampionRoles } = await import("@/lib/tower-season-announce");
            const proposals = await proposeTowerSeasonAnnouncements(new Date());
            const revokes = await sweepExpiredChampionRoles(new Date());
            logger.info("cron:notification-executor", "Annonces de podium Tower.", { ...proposals, ...revokes });
          }
        } catch (error) {
          persistServerError("cron:tower-awards", error, { route: "cron/notification-executor" });
          logger.error("cron:tower-awards", error, { owner });
        }
      }
      if (isExclusiveUnlockEnabled()) {
        try {
          const { grantExclusiveCards } = await import("@/lib/tcg/exclusive-unlocks");
          logger.info("cron:notification-executor", "Cartes exclusives.", await grantExclusiveCards(undefined, new Date(startedAt + 35000)));
        } catch (error) {
          persistServerError("cron:tcg-exclusive", error, { route: "cron/notification-executor" });
          logger.error("cron:tcg-exclusive", error, { owner });
        }
      }
      if (towerEnabled && isTowerCosmeticsEnabled()) {
        try {
          const { grantTowerCosmetics } = await import("@/lib/tower-cosmetics");
          logger.info("cron:notification-executor", "Cosmétiques de la Tour.", await grantTowerCosmetics());
        } catch (error) {
          persistServerError("cron:tower-cosmetics", error, { route: "cron/notification-executor" });
          logger.error("cron:tower-cosmetics", error, { owner });
        }
      }
      const seasonPassEnabled = isSeasonPassEnabled();
      if (seasonPassEnabled) {
        try {
          const { settleSeasonPasses } = await import("@/lib/season-pass/settlement");
          const seasonPass = await settleSeasonPasses(new Date(startedAt + 30000));
          logger.info("cron:notification-executor", "Pass de saison.", { ...seasonPass });
        } catch (error) {
          persistServerError("cron:season-pass", error, { route: "cron/notification-executor" });
          logger.error("cron:season-pass", error, { owner });
        }
      }
      // Le travail Tower, le pass de saison et les livraisons partagent le budget existant de 50 s.
      const summary = await runExecutorBatch({
        resolver: DISPATCH_RESOLVER, owner,
        ...(towerEnabled || seasonPassEnabled || isExclusiveUnlockEnabled() ? { batchBudgetMs: Math.max(0, 50000 - (Date.now() - startedAt)) } : {}),
      });
      logger.info("cron:notification-executor", "Batch fin.", {
        ...summary,
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      persistServerError("cron:notification-executor", error, { route: "cron/notification-executor" });
      logger.error("cron:notification-executor", error, { owner, durationMs: Date.now() - startedAt });
    }
  });

  return NextResponse.json({ enabled: true, status: "accepted" }, { status: 202 });
}
