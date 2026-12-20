import { NextResponse } from "next/server";
import { checkCronAuth } from "@/lib/cron-auth";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * Sonde de santé pour un monitoring externe (cron-job.org, UptimeRobot…) :
 * répond 200 si l'app tourne ET que la base répond à un `SELECT 1`, 503 sinon.
 *
 * Authentification par un secret DÉDIÉ, `HEALTH_CHECK_SECRET`, distinct de
 * `CRON_SECRET` : un outil de supervision ne doit pas pouvoir déclencher les
 * tâches métier des routes `/api/cron/*`. `CRON_SECRET` n'ouvre pas cette route.
 * Même comportement fail-closed que les crons (`checkCronAuth` : secret absent
 * → 503 route désactivée, en-tête absent/incorrect → 401, Preview refusée) :
 * une sonde publique réveillerait Neon à chaque requête anonyme. Ne renvoie
 * aucun secret, aucune variable d'environnement, aucune donnée métier.
 */
export async function GET(request: Request) {
  const auth = checkCronAuth(process.env.HEALTH_CHECK_SECRET, request.headers.get("authorization"));
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.status === 503 ? "not_configured" : "unauthorized" },
      { status: auth.status }
    );
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    logger.error("health", error);
    return NextResponse.json({ ok: false, db: "error" }, { status: 503 });
  }

  return NextResponse.json({ ok: true, db: "ok" });
}
