import { NextResponse } from "next/server";
import { backfillTournamentBadges } from "@/lib/backfill-badges";
import { verifyCronRequest } from "@/lib/cron-auth";

export const maxDuration = 60;

/**
 * Rattrapage à la demande des badges « tournois remportés », `Authorization: Bearer <CRON_SECRET>`. ESSAI par défaut : le résumé dit
 * combien de badges manquent, rien n'est écrit. `?execute=true` (valeur exacte) les attribue, sans notification ; rejouable.
 */
export async function POST(request: Request) {
  const auth = verifyCronRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.status === 503 ? "not_configured" : "unauthorized" }, { status: auth.status });
  }
  return NextResponse.json(await backfillTournamentBadges({ execute: new URL(request.url).searchParams.get("execute") === "true" }));
}
