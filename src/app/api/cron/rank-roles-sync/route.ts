import { NextResponse, after } from "next/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { runRankRoleCron } from "@/lib/discord-rank-roles";
import { rankRolesMode } from "@/lib/discord-rank-roles-rules";
import { withRoleCreationLock } from "@/lib/discord-role-lock";
import { persistServerError } from "@/lib/error-log";
import { logger } from "@/lib/logger";

export const maxDuration = 60;

/**
 * E04 : met en file les membres dont le rang ou le grade a changé (100 au plus par serveur et par passage). Aucun déclencheur créé.
 * Hors mode `execute` (éteint, essai ou retour arrière), ne lit et n'écrit rien.
 */
export async function GET(request: Request) {
  const auth = verifyCronRequest(request);
  if (!auth.ok) {
    if (auth.status === 503) return NextResponse.json({ error: "not_configured" }, { status: 503 });
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (rankRolesMode() !== "execute") return NextResponse.json({ enabled: false });
  after(async () => {
    try {
      const locked = await withRoleCreationLock({ guildId: "rank-roles", key: "all", waitMs: 0, run: () => runRankRoleCron() });
      logger.info("cron:rank-roles-sync", locked.status === "busy" ? "Passage déjà en cours : ignoré." : "fin", locked.status === "busy" ? {} : locked.value);
    } catch (error) {
      persistServerError("cron:rank-roles-sync", error, { route: "cron/rank-roles-sync" });
      logger.error("cron:rank-roles-sync", error);
    }
  });
  return NextResponse.json({ status: "accepted" }, { status: 202 });
}
