import { NextResponse } from "next/server";
import { finalizeSeasonIfDue } from "@/lib/seasons";
import { generateMonthlyRecapIfDue } from "@/lib/monthly-recap";
import { logger } from "@/lib/logger";
import { purgeSteamPlayDays } from "@/lib/steam-play-xp";
import { purgeDiscordPlay } from "@/lib/discord-play";
import { persistServerError, purgeServerErrors } from "@/lib/error-log";
import { purgeRankRoleErasures } from "@/lib/discord-rank-roles";
import { verifyCronRequest } from "@/lib/cron-auth";
import { purgeExpiredYearRecapBatch } from "@/lib/retention";

/**
 * Sprint 4 (Recap mensuel Wrapped + Saisons mensuelles) — un seul cron
 * quotidien pour les deux tâches "mensuelles" du sprint, plutôt que deux
 * routes séparées : les deux ne font quelque chose qu'à une date précise
 * du mois (`finalizeSeasonIfDue` vérifie `endDate`, `generateMonthlyRecapIfDue`
 * agit du 1er au 7) et sont chacune un no-op silencieux le reste du
 * temps — inutile de payer deux appels externes cron-job.org par jour pour
 * ça. Même protection `CRON_SECRET` que les autres crons du projet.
 */
export async function GET(request: Request) {
  const auth = verifyCronRequest(request);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.status === 503 ? "not_configured" : "unauthorized" },
      { status: auth.status }
    );
  }

  try {
    await finalizeSeasonIfDue();
  } catch (error) {
    persistServerError("cron:monthly-tasks", error, { route: "cron/monthly-tasks" });
    logger.error("cron:monthly-tasks", error, { task: "finalizeSeasonIfDue" });
  }

  try {
    await generateMonthlyRecapIfDue();
  } catch (error) {
    persistServerError("cron:monthly-tasks", error, { route: "cron/monthly-tasks" });
    logger.error("cron:monthly-tasks", error, { task: "generateMonthlyRecapIfDue" });
  }

  // Purge du journal d'erreurs à 30 jours (docs/CRONS.md) : ce cron quotidien tourne même interrupteurs éteints.
  try {
    await purgeServerErrors();
  } catch (error) {
    logger.error("cron:monthly-tasks", error, { task: "purgeServerErrors" });
  }

  // Compteurs journaliers de l'XP Steam : purge à 30 jours (table vide tant que STEAM_PLAY_XP_ENABLED est éteint).
  try {
    await purgeSteamPlayDays();
  } catch (error) {
    persistServerError("cron:monthly-tasks", error, { route: "cron/monthly-tasks" });
    logger.error("cron:monthly-tasks", error, { task: "purgeSteamPlayDays" });
  }

  // R12 : filet de la purge que le bot fait chaque jour (tables vides tant que la présence Discord est éteinte).
  try {
    await purgeDiscordPlay();
  } catch (error) {
    persistServerError("cron:monthly-tasks", error, { route: "cron/monthly-tasks" });
    logger.error("cron:monthly-tasks", error, { task: "purgeDiscordPlay" });
  }

  // Identifiant Discord d'un compte supprimé, gardé le temps de retirer ses rôles (E04) : 30 jours au plus, même file éteinte ou en échec.
  try {
    await purgeRankRoleErasures();
  } catch (error) {
    persistServerError("cron:monthly-tasks", error, { route: "cron/monthly-tasks" });
    logger.error("cron:monthly-tasks", error, { task: "purgeRankRoleErasures" });
  }

  // A68 : l'échéance des archives du bilan ne dépend pas de la simulation de purge des soirées.
  try {
    const deleted = await purgeExpiredYearRecapBatch({ dryRun: false });
    logger.info("cron:monthly-tasks", "Purge des archives du bilan.", { deleted });
  } catch (error) {
    persistServerError("cron:monthly-tasks", error, { route: "cron/monthly-tasks" });
    logger.error("cron:monthly-tasks", error, { task: "purgeExpiredYearRecapBatch" });
  }

  return NextResponse.json({ ok: true });
}
