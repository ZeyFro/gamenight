import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sendSessionReminder } from "@/lib/discord-reminder";
import { WEBHOOK_ANNOUNCE_DISABLED_FOR_PRIVACY } from "@/lib/discord";
import { enqueueSessionReminderDelivery } from "@/lib/session-announce";
import { runProjectLifecycle } from "@/lib/project-space-queue";
import { runPlayerClassifiedForumLifecycle } from "@/lib/player-classified-forum";
import { sweepDissolvedTeamSpaces, sweepPendingTeamSpaces } from "@/lib/discord-team-space-sweep";
import { scheduleSessionSpaces } from "@/lib/session-space-queue";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { verifyCronRequest } from "@/lib/cron-auth";
import { toWallClock, wallClockNow } from "@/lib/wallclock";
import { acquireCronLock, releaseCronLock } from "@/lib/cron-lock";
import {
  applyReminderResults,
  computeTimingsDue,
  parseRemindersSent,
  isReminderForSchedule,
  reminderSchedulePayload,
  type ReminderSendOutcome,
} from "@/lib/reminders";

/**
 * Durée maximale de 60 s : le bail du CronLock s'appuie sur cette limite.
 * Route de rappels des sessions, appelée par un ordonnanceur externe dont
 * la cadence est configurée hors dépôt (voir docs/CRONS.md). Aucun
 * déclencheur Vercel Cron n’est défini dans le dépôt.
 *
 * La route échoue de façon fermée si CRON_SECRET manque ou si l’en-tête
 * Authorization: Bearer CRON_SECRET n’est pas valide. Ses interrupteurs
 * fonctionnels restent indépendants de cette authentification.
 */
export const maxDuration = 60;
/** Marge sous `maxDuration` et sous le bail du verrou : hors Vercel, seul ce budget arrête la boucle. */
const TIME_BUDGET_MS = 45_000;

/**
 * Fix bug remonté (cron "Rappels" en Échec + Inactif sur cron-job.org
 * depuis le 21/08 — date de la migration Vercel Cron → cron externe,
 * `git log`, aucun renommage de route depuis) — cette route n'avait ni
 * log en tout premier ni `try/catch` : une seule erreur non prévue (ex.
 * base de données momentanément injoignable) faisait planter tout le
 * handler avec un 500 non capturé, jamais visible dans le corps de la
 * réponse. cron-job.org désactive automatiquement un job après plusieurs
 * échecs consécutifs — un job resté "Inactif" depuis reste inactif tant
 * que personne ne le réactive manuellement dans son tableau de bord, un
 * changement de code ne peut pas le faire à sa place (voir docs/CRONS.md).
 * Même remède que `refresh-discord-profiles` (PR précédente) : log
 * "Handler appelé." avant toute condition, et la cause exacte remonte
 * maintenant dans le JSON de réponse (`error`) plutôt que de dépendre
 * uniquement des Vercel Logs.
 *
 * Fix bugs remontés (round 2) — deux problèmes distincts corrigés
 * ensemble :
 * 1. Un rappel était ajouté à `remindersSent` MÊME quand l'envoi Discord
 *    échouait (l'ancien code ne testait `result.ok` que pour un log) : un
 *    échec restait marqué "envoyé" pour toujours, sans jamais pouvoir être
 *    réessayé. La logique de décision (`computeTimingsDue`/
 *    `applyReminderResults`, `src/lib/reminders.ts`) n'ajoute désormais un
 *    timing à `remindersSent` qu'après un succès Discord confirmé — un
 *    échec (y compris une exception inattendue, voir plus bas) reste
 *    absent, donc automatiquement réessayable au prochain passage.
 * 2. `new Date()` (heure réelle du serveur Vercel, UTC) était utilisé
 *    à la place de `wallClockNow()` (heure murale de Paris — convention
 *    de tout le projet pour comparer aux dates de session, voir
 *    `wallclock.ts`) : décalage de 1-2h (CET/CEST) sur le calcul du temps
 *    restant ET sur le filtre Prisma. Une seule référence `wallClockNow()`
 *    par exécution, réutilisée pour les deux.
 *
 * Fix bug remonté (F7, rappels Discord en double si deux exécutions du
 * cron externe se chevauchent) — verrou global (`CronLock`, voir
 * `src/lib/cron-lock.ts`) acquis avant la boucle ci-dessous et libéré
 * dans le `finally` : la boucle d'envoi elle-même (sélection des
 * sessions, `computeTimingsDue`, `sendSessionReminder`,
 * `applyReminderResults`/`remindersSent`) n'est PAS modifiée par ce fix,
 * seul l'admission d'une exécution au tout début change. Si le verrou est
 * déjà détenu par une autre exécution en cours, ce run s'arrête
 * immédiatement (`skipped: "already_running"`, 200 — cas normal, pas une
 * erreur). Si la ligne `CronLock` manque ou que l'acquisition échoue pour
 * toute autre raison, la route échoue de façon EXPLICITE
 * (`error: "cron_lock_unavailable"`) et n'envoie AUCUN rappel — jamais de
 * dégradation silencieuse vers un envoi non protégé, même si ce cas ne
 * devrait jamais se produire en pratique (la ligne est créée par la
 * migration `20260914120000_add_cron_lock`, appliquée avant tout
 * déploiement). Limites résiduelles assumées et documentées dans
 * `cron-lock.ts` et docs/CRONS.md : un doublon reste possible si une
 * exécution dépasse elle-même le bail du verrou, et un rappel peut rester
 * manqué si la prochaine exécution qui réussit arrive après la date de la
 * session (comportement de filtrage inchangé, déjà présent avant ce fix).
 */
export async function GET(request: Request) {
  logger.info("cron:reminders", "Handler appelé.");

  const auth = verifyCronRequest(request);
  if (!auth.ok) {
    if (auth.status === 503) {
      logger.error("cron:reminders", "CRON_SECRET non configurée — route désactivée.");
      return NextResponse.json({ error: "not_configured" }, { status: 503 });
    }
    logger.warn("cron:reminders", "Authorization manquante/invalide — 401.");
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const lock = await acquireCronLock();
  if (!lock.acquired) {
    if (lock.reason === "locked") {
      logger.info(
        "cron:reminders",
        "Verrou déjà détenu par une autre exécution en cours — run ignoré (évite un doublon)."
      );
      return NextResponse.json({ checked: 0, sent: [], failed: [], skipped: "already_running" });
    }
    // lock.reason === "missing_row" — anomalie d'infra qui ne devrait
    // jamais se produire (ligne créée par la migration au déploiement) :
    // fail closed, aucun envoi non protégé, erreur explicite distincte du
    // cas normal ci-dessus.
    logger.error(
      "cron:reminders",
      "Verrou CronLock indisponible — aucun rappel envoyé (fail closed)."
    );
    return NextResponse.json(
      { checked: 0, sent: [], failed: [], error: "cron_lock_unavailable" },
      { status: 200 }
    );
  }

  const startedAt = Date.now();
  try {
    const now = wallClockNow();
    const sessions = await prisma.session.findMany({
      // Les rappels partent aussi PENDANT le vote (chemin bot uniquement : le
      // webhook, lui, ne poste plus rien, et exige un jeu décidé). Avant, une
      // soirée VOTING était ignorée : un « 15h avant » ne partait jamais et un
      // « 1h avant » était perdu si le vote se clôturait trop près de la soirée.
      where: {
        date: { gt: now },
        OR: [
          { status: "SCHEDULED", decidedGameId: { not: null } },
          { status: "VOTING", announceViaBot: true },
        ],
      },
      include: { decidedGame: true },
    });

    const sent: string[] = [];
    const failed: string[] = [];
    const staleSkipped: string[] = [];

    for (const session of sessions) {
      if (Date.now() - startedAt >= TIME_BUDGET_MS) {
        logger.warn("cron:reminders", "Budget de temps atteint : rappels restants au prochain passage.");
        break;
      }
      // `createdAt` est un vrai instant UTC ; `date` et `now` sont en horloge murale.
      const { toSend, toResolveWithoutSending } = computeTimingsDue(
        { ...session, createdAt: toWallClock(session.createdAt) },
        now
      );
      if (!toSend && toResolveWithoutSending.length === 0) continue;

      const outcomes: ReminderSendOutcome[] = [];

      if (toSend) {
        const { minutes, actualMinutesRemaining } = toSend;
        try {
          // Chemin bot (chantier annonces Discord/fils) : n'ENVOIE rien
          // ici — enqueue une livraison `thread-reminder-<minutes>`
          // (occurrence = palier + génération du créneau ; un appel répété
          // pour le même créneau ne duplique jamais la ligne). `ok` ici signifie
          // "enqueue réussi", pas "posté dans le fil" — la livraison
          // réelle (et ses propres tentatives/backoff si le fil n'existe
          // pas encore) reste entièrement de la responsabilité de
          // l'exécuteur (`session-announce.ts`/`notification-executor.ts`),
          // jamais réessayée par ce cron une fois enqueue confirmé. Le
          // libellé affiché ("dans Xh/Xmin !") n'est PAS calculé ici pour
          // ce chemin : `resolveThreadReminder` le recalcule à partir du
          // temps RÉELLEMENT restant au moment du traitement effectif
          // (potentiellement décalé si l'exécuteur traite la livraison
          // plus tard), jamais figé à l'enqueue — voir son commentaire.
          const ok = session.announceViaBot
            ? await enqueueSessionReminderDelivery(session.id, minutes, session).then(
                (queued) => queued,
                (error) => {
                  logger.error(
                    "cron:reminders",
                    `Échec enqueue rappel bot ${minutes}min pour la session ${session.id}: ${String(error)}`,
                    { sessionId: session.id, minutes }
                  );
                  return false;
                }
              )
            : await sendSessionReminder(session, actualMinutesRemaining).then((result) => {
                // Chantier confidentialité des soirées — ce chemin webhook
                // ne poste plus JAMAIS dans Discord (voir le commentaire de
                // `WEBHOOK_ANNOUNCE_DISABLED_FOR_PRIVACY`, src/lib/discord.ts).
                // Traité comme "traité avec succès" pour `remindersSent` :
                // un échec RÉEL (webhook down) était auparavant réessayé au
                // prochain passage externe, ce qui a du sens — mais ce
                // résultat-ci ne changera JAMAIS d'issue en retentant, le
                // retenter indéfiniment ne ferait que ré-écrire les mêmes
                // notifications internes à chaque passage jusqu'à la
                // session, sans jamais aboutir à un vrai envoi.
                if (!result.ok && result.error === WEBHOOK_ANNOUNCE_DISABLED_FOR_PRIVACY) return true;
                return result.ok;
              });
          outcomes.push({ minutes, ok });
          if (ok) {
            sent.push(`${session.id}:${minutes}min`);
          } else {
            failed.push(`${session.id}:${minutes}min`);
          }
        } catch (error) {
          // Une exception inattendue sur UN rappel (ex. base de données
          // momentanément injoignable pendant l'envoi) ne doit abattre ni
          // les autres timings de cette session ni les sessions
          // suivantes — classé en échec (donc réessayable), la vraie
          // cause reste dans les Vercel Logs, jamais dans la réponse JSON
          // (pas de détail d'erreur potentiellement sensible exposé).
          outcomes.push({ minutes, ok: false });
          failed.push(`${session.id}:${minutes}min`);
          persistServerError("cron:reminders", error, { route: "cron/reminders" });
          logger.error("cron:reminders", error, { sessionId: session.id, minutes });
        }
      }

      if (toResolveWithoutSending.length > 0) {
        staleSkipped.push(
          ...toResolveWithoutSending.map((minutes) => `${session.id}:${minutes}min`)
        );
      }

      const hasNewSuccess = outcomes.some((outcome) => outcome.ok);
      if (hasNewSuccess || toResolveWithoutSending.length > 0) {
        // Écriture conditionnelle sur la valeur lue (compare-and-set) : si une
        // écriture concurrente a changé `remindersSent` depuis la lecture, on
        // relit et on fusionne au lieu d'écraser. Isolé par session : un échec
        // ici ne saute pas les suivantes ; l'enqueue étant idempotent, le
        // prochain passage rejouera sans doublon.
        try {
          let current: Prisma.JsonValue | undefined = session.remindersSent;
          let saved = false;
          for (let attempt = 0; attempt < 3 && current !== undefined; attempt++) {
            const { count } = await prisma.session.updateMany({
              where: { id: session.id, date: session.date, remindersSent: { equals: current ?? Prisma.JsonNull } },
              data: {
                remindersSent: applyReminderResults(
                  parseRemindersSent(current),
                  outcomes,
                  toResolveWithoutSending
                ),
              },
            });
            if (count === 1) {
              saved = true;
              break;
            }
            const fresh = await prisma.session.findUnique({
                where: { id: session.id },
                select: { date: true, remindersSent: true },
              });
            // Une replanification a remplacé la génération : ne jamais y
            // recopier les succès ni les seuils obsolètes de l'ancien créneau.
            current = fresh && isReminderForSchedule(reminderSchedulePayload(session), fresh)
              ? fresh.remindersSent : undefined;
          }
          if (!saved && current !== undefined) {
            logger.warn(
              "cron:reminders",
              "remindersSent non écrit après 3 tentatives (écritures concurrentes) : rejeu au prochain passage.",
              { sessionId: session.id, minutes: [...outcomes.filter((o) => o.ok).map((o) => o.minutes), ...toResolveWithoutSending] }
            );
          }
        } catch (error) {
          persistServerError("cron:reminders", error, { route: "cron/reminders" });
          logger.error("cron:reminders", error, { sessionId: session.id });
        }
      }
    }

    // Espaces Discord de soirée (SESSION_VISIBILITY_ENABLED) : file seulement, jamais d'appel Discord ici.
    // Une erreur ne doit ni masquer les rappels envoyés ni être silencieuse : loggée, rejouée au passage suivant.
    const spaces = await scheduleSessionSpaces(now).catch((error: unknown) => {
      persistServerError("cron:reminders", error, { route: "cron/reminders" });
      logger.error("cron:reminders", error, { step: "session-spaces" });
      return null;
    });

    // Projets à organisateur (PROJECT_ORGANIZER_ENABLED) : clôture à la date de fin, archivage à J+7 (file seulement).
    const projects = await runProjectLifecycle(now).catch((error: unknown) => {
      persistServerError("cron:reminders", error, { route: "cron/reminders" });
      logger.error("cron:reminders", error, { step: "project-lifecycle" });
      return null;
    });

    // Annonces joueurs (PLAYER_CLASSIFIED_FORUM_RELAY_ENABLED) : fermeture des posts expirés (file seulement).
    // `expiresAt`/`createdAt` sont de VRAIS instants : ne jamais lui passer l'heure murale `now`.
    const playerListings = await runPlayerClassifiedForumLifecycle(new Date()).catch((error: unknown) => {
      persistServerError("cron:reminders", error, { route: "cron/reminders" });
      logger.error("cron:reminders", error, { step: "player-classified-forum" });
      return null;
    });

    // Espaces d'équipe dissous dont les salons existent encore (D5) : rattrapage idempotent, file seulement (jamais d'appel Discord ici).
    const teamSpaces = await sweepDissolvedTeamSpaces().catch((error: unknown) => {
      persistServerError("cron:reminders", error, { route: "cron/reminders" });
      logger.error("cron:reminders", error, { step: "team-space-sweep" });
      return null;
    });

    // Équipes sans espace (quota atteint ou échec de création) : reprise par ancienneté dès qu'une place se libère, au plus 3 par passage (file seulement).
    const pendingTeamSpaces = await sweepPendingTeamSpaces().catch((error: unknown) => {
      persistServerError("cron:reminders", error, { route: "cron/reminders" });
      logger.error("cron:reminders", error, { step: "team-space-pending" });
      return null;
    });

    logger.info(
      "cron:reminders",
      `${sent.length} rappel(s) envoyé(s), ${failed.length} échec(s), ${staleSkipped.length} seuil(s) obsolète(s) consommé(s) sans envoi, sur ${sessions.length} session(s) vérifiée(s).`
    );
    return NextResponse.json({ checked: sessions.length, sent, failed, staleSkipped, ...(spaces?.enabled ? { sessionSpaces: spaces } : {}), ...(projects?.enabled ? { projects } : {}), ...(playerListings?.enabled ? { playerListings } : {}), ...(teamSpaces?.enabled ? { teamSpaces } : {}), ...(pendingTeamSpaces?.enabled ? { pendingTeamSpaces } : {}) });
  } catch (error) {
    // Ne jamais laisser une erreur inattendue remonter en 500 non
    // capturé — cron-job.org compte ça comme un échec et finit par
    // désactiver le job après plusieurs échecs consécutifs (root cause
    // probable du bug remonté). Retourne 200 avec la cause en clair :
    // le run reste visible comme "réussi" côté cron-job.org (le run a
    // bien eu lieu), mais l'erreur reste diagnosticable sans dépendre
    // uniquement des Vercel Logs. Filet de sécurité global pré-existant
    // (panne avant même la boucle par session, ex. connexion DB) —
    // différent du try/catch par rappel ci-dessus, qui ne renvoie jamais
    // le détail dans le JSON.
    persistServerError("cron:reminders", error, { route: "cron/reminders" });
    logger.error("cron:reminders", error);
    return NextResponse.json(
      {
        checked: 0,
        sent: [],
        failed: [],
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 200 }
    );
  } finally {
    // Libération dans TOUS les cas (succès comme erreur) — sinon un run
    // qui plante avant le return laisserait le verrou détenu jusqu'à
    // l'expiration du bail, retardant inutilement la prochaine exécution
    // réussie.
    await releaseCronLock(lock.token);
  }
}
