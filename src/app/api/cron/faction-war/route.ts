import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { runFactionWars } from "@/lib/faction-war/closing";
import { isFactionWarEnabled } from "@/lib/faction-war/config";
import { isVercelPreview } from "@/lib/preview-safety";

export const maxDuration = 60;

/**
 * Guerre des factions (S02) : clôt la guerre du mois passé et ouvre celle du mois. Rejouable. Fail-closed : 503 sans CRON_SECRET ; Preview bloquée ; sans
 * FACTION_WAR_ENABLED aucun traitement. 500 si une communauté a échoué, pour que le planificateur externe le signale. Aucune cadence créée (docs/CRONS.md).
 */
export async function GET(request: Request) {
  if (isVercelPreview()) return NextResponse.json({ error: "preview_disabled" }, { status: 503 });
  const authorized = verifyCronRequest(request);
  if (!authorized.ok) return NextResponse.json({ error: "unauthorized" }, { status: authorized.status });
  if (!isFactionWarEnabled()) return NextResponse.json({ enabled: false });
  const report = await runFactionWars(new Date(Date.now() + 25_000));
  return NextResponse.json({ enabled: true, ...report }, { status: report.failed > 0 ? 500 : 200 });
}
