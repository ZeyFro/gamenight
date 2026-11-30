import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { closeOverdueScheduledSessions, closeSession } from "@/lib/sessions";
import { processOpenRoulettes } from "@/lib/roulette";
import { settleAllDueInstantSessions } from "@/lib/instant-sessions";
import { ensureActiveSeasonsExist } from "@/lib/seasons";
import { wallClockNow } from "@/lib/wallclock";
import { logger } from "@/lib/logger";
import { persistServerError } from "@/lib/error-log";
import { verifyCronRequest } from "@/lib/cron-auth";

/**
 * Route appelée par un ordonnanceur externe ; sa cadence est configurée
 * hors dépôt. Voir docs/CRONS.md pour la liste des routes et méthodes.
 *
 * Corrige le bug remonté en prod : la clôture d'une session (annonce
 * Discord "🎮 Soirée validée") était jusqu'ici entièrement "paresseuse"
 * (`closeSessionIfDue`, déclenchée uniquement quand quelqu'un charge `/`,
 * `/sessions` ou `/sessions/[id]`) — si personne n'ouvrait l'app après
 * l'heure de la session, la notif attendait le prochain visiteur, parfois
 * 1h+ plus tard. Cette route trouve les sessions `VOTING` dont le vote
 * est fermé (`votingDeadline`, ou à défaut `date`) et les clôture
 * immédiatement, sans attendre un chargement de page.
 *
 * Idempotent et concurrence-safe : réutilise `closeSession`
 * (`src/lib/sessions.ts`), qui réclame désormais la clôture par un
 * `updateMany` atomique conditionné sur `status: "VOTING"` — si
 * `closeSessionIfDue` (déclenchement paresseux, toujours en place comme
 * filet de sécurité) a déjà traité une session entre le `findMany`
 * ci-dessous et l'appel à `closeSession`, ce dernier renvoie simplement
 * `null` sans reposter sur Discord.
 *
 * Fix bug prod (cycle de vie des soirées, fin août 2026) : cette route
 * fait maintenant DEUX passes. D'abord `VOTING → SCHEDULED/CANCELLED`
 * (ci-dessus, avec le nouveau cas "0 votant → CANCELLED en silence", cf.
 * `closeSession`) ; ensuite `SCHEDULED → DONE`
 * (`closeOverdueScheduledSessions`), qui n'avait jusqu'ici AUCUN
 * déclenchement automatique (seulement le bouton manuel "Marquer comme
 * terminée") — une soirée décidée restait donc "Prévue" indéfiniment,
 * visible pour toujours dans "À venir" et capable de rafler "Prochaine
 * soirée" sur `/`. `wallClockNow()` (et non `new Date()` brut) partout
 * ici : les dates stockées représentent l'heure de Paris, pas un vrai
 * instant UTC (cf. `src/lib/wallclock.ts`) — comparer avec l'heure UTC
 * réelle du serveur décalait toutes ces clôtures de 1-2h (CET/CEST).
 */
/** Filet de sécurité de la route (même convention que les autres crons). */
export const maxDuration = 60;

/**
 * Budget de travail, sous `maxDuration` : au-delà, la route n'entame plus de
 * nouvel élément et répond `budgetExhausted: true` ; le reste est repris au passage
 * suivant (chaque étape est idempotente). Évite les coupures à 60 s observées
 * en production, qui interrompaient une clôture en plein milieu.
 */
export const TIME_BUDGET_MS = 45_000;

/**
 * Chaque passe est isolée : une exception dans l'une (base injoignable, session
 * qui plante) ne doit ni sauter les suivantes ni renvoyer un 500 — cron-job.org
 * désactive un job après plusieurs échecs consécutifs (cf. cron reminders).
 */
async function runPass<T>(task: string, fallback: T, errors: string[], fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    persistServerError("cron:close-sessions", error, { route: "cron/close-sessions" });
    logger.error("cron:close-sessions", error, { task });
    errors.push(task);
    return fallback;
  }
}

export async function GET(request: Request) {
  const auth = verifyCronRequest(request);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.status === 503 ? "not_configured" : "unauthorized" },
      { status: auth.status }
    );
  }

  // Garde-fou idempotent — voir le commentaire sur `ensureActiveSeasonsExist`
  // (src/lib/seasons.ts). Best-effort : une panne ici ne doit jamais
  // empêcher la clôture des sessions, seule vraie responsabilité de ce cron.
  try {
    await ensureActiveSeasonsExist();
  } catch (error) {
    persistServerError("cron:close-sessions", error, { route: "cron/close-sessions" });
    logger.error("cron:close-sessions", error, { task: "ensureActiveSeasonsExist" });
  }

  const startedAt = Date.now();
  const shouldContinue = () => Date.now() - startedAt < TIME_BUDGET_MS;

  const errors: string[] = [];
  const now = wallClockNow();
  const dueSessions = await runPass("findDueSessions", [] as { id: string; date: Date }[], errors, () =>
    prisma.session.findMany({
      where: {
        status: "VOTING",
        OR: [{ votingDeadline: { lte: now } }, { votingDeadline: null, date: { lte: now } }],
      },
      select: { id: true, date: true },
    })
  );

  const closed: string[] = [];
  const skipped: string[] = [];

  for (const session of dueSessions) {
    if (!shouldContinue()) break;
    let result: Awaited<ReturnType<typeof closeSession>>;
    try {
      result = await closeSession(session.id);
    } catch (error) {
      persistServerError("cron:close-sessions", error, { route: "cron/close-sessions" });
      logger.error("cron:close-sessions", error, { task: "closeSession", sessionId: session.id });
      errors.push(`closeSession:${session.id}`);
      continue;
    }
    if (!result) {
      // Déjà réclamée entretemps par closeSessionIfDue (course gagnée par
      // l'autre déclencheur) — pas une erreur, juste rien à faire de plus.
      skipped.push(session.id);
      logger.info(
        "cron:close-sessions",
        `Session ${session.id} déjà clôturée par ailleurs — ignorée.`
      );
      continue;
    }

    if (result.pending) {
      // B03 : 0 vote — rien n'est décidé ni annulé automatiquement, l'organisateur tranche depuis la page de la soirée.
      skipped.push(session.id);
      logger.info(
        "cron:close-sessions",
        `Session ${session.id} laissée en vote (0 vote, ${result.pending === "choose_game" ? "choix du jeu" : "confirmation de l'annulation"} par l'organisateur).`
      );
      continue;
    }

    closed.push(session.id);
    if (!result.discord) {
      logger.info("cron:close-sessions", `Session ${session.id} clôturée sans annonce Discord.`);
    } else if (!result.discord.ok) {
      logger.error(
        "cron:close-sessions",
        `Session ${session.id} clôturée, mais échec de l'annonce Discord: ${result.discord.error}`,
        { sessionId: session.id }
      );
    } else {
      logger.info("cron:close-sessions", `Session ${session.id} clôturée et annoncée sur Discord.`);
    }
  }

  // Toujours APRÈS la clôture des votes ci-dessus : une soirée à 0 votant
  // vient de passer CANCELLED, donc ne peut plus apparaître dans la
  // requête SCHEDULED de closeOverdueScheduledSessions (cf. son
  // commentaire) — l'ordre des deux passes garantit qu'une soirée à 0
  // votant ne peut jamais atteindre DONE.
  const done = await runPass("closeOverdueScheduledSessions", [] as string[], errors, () => closeOverdueScheduledSessions({ shouldContinue }));
  if (done.length > 0) {
    logger.info(
      "cron:close-sessions",
      `${done.length} soirée(s) SCHEDULED passée(s) DONE (délai de grâce dépassé) : ${done.join(", ")}`
    );
  }

  // Roulette asynchrone (Sprint 3) — même cron, même logique de
  // déclenchement que la clôture de session ci-dessus : rappel (deadline
  // − 1h) puis tirage des roulettes `OPEN` dont la deadline est dépassée.
  // Voir `src/lib/roulette.ts` pour le détail (verrous atomiques, mêmes
  // mécaniques que `claimSessionClose`).
  const roulettes = await runPass("processOpenRoulettes", null as Awaited<ReturnType<typeof processOpenRoulettes>> | null, errors, () => processOpenRoulettes({ shouldContinue }));

  // V2 ("Jouer maintenant") — même cron, même logique de déclenchement :
  // règle TOUTES les sessions instantanées dont `expiresAt` est dépassée
  // (3h fixes, jamais repoussées), y compris si AUCUN navigateur n'a
  // rechargé la page depuis. Inconditionnel (comme le reste de cette
  // route) — jamais gouverné par `RETENTION_CLEANUP_ENABLED`, qui ne
  // concerne que la SUPPRESSION des lignes 7 jours plus tard (voir
  // `retention.ts`), un chantier bien séparé de cette clôture de cycle de
  // vie. `settleAllDueInstantSessions` referme la session (statut, tous
  // les intervalles de présence encore ouverts) ET règle l'XP de
  // participation — jamais un état "expirée mais pas encore réglée"
  // observable après le passage de ce cron.
  const instantSessions = await runPass("settleAllDueInstantSessions", [] as string[], errors, () => settleAllDueInstantSessions({ shouldContinue }));
  if (instantSessions.length > 0) {
    logger.info(
      "cron:close-sessions",
      `${instantSessions.length} session(s) instantanée(s) expirée(s) réglée(s) : ${instantSessions.join(", ")}`
    );
  }

  // Budget atteint : du travail a pu rester (repris au passage suivant).
  const budgetExhausted = !shouldContinue();
  if (budgetExhausted) {
    logger.warn(
      "cron:close-sessions",
      `Budget de ${TIME_BUDGET_MS / 1000} s atteint — travail éventuel restant reporté au passage suivant.`
    );
  }

  return NextResponse.json({
    checked: dueSessions.length,
    closed,
    skipped,
    done,
    roulettes,
    instantSessions,
    ...(budgetExhausted ? { budgetExhausted: true } : {}),
    ...(errors.length ? { errors } : {}),
  });
}
