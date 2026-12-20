import { STEAM_ACTIVITY_SHARED_WHERE } from "@/lib/steam-privacy";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyCronRequest } from "@/lib/cron-auth";
import { isGameRankImportEnabled, importRanksForUser } from "@/lib/game-rank-import";
import { processInBatches } from "@/lib/cron-batch";

export const maxDuration = 60;
const BATCH_SIZE = 4;
const TIME_BUDGET_MS = 45_000;

/** Import idempotent des rangs publics. Éteint par défaut, lecture des seuls comptes déclarés. */
export async function GET(request: Request) {
  const auth = verifyCronRequest(request);
  if (!auth.ok) return NextResponse.json({ error: auth.status === 503 ? "not_configured" : "unauthorized" }, { status: auth.status });
  if (!isGameRankImportEnabled()) return NextResponse.json({ enabled: false, imported: 0 });

  const users = await prisma.user.findMany({
    where: { OR: [{ riotId: { not: null } }, { faceitNickname: { not: null } }, { hypixelUsername: { not: null } }, STEAM_ACTIVITY_SHARED_WHERE] },
    select: { id: true, riotId: true, faceitNickname: true, hypixelUsername: true, steamId64: true, steamPlayXpEnabled: true, gameRankImportCheckedAt: true },
    orderBy: [{ gameRankImportCheckedAt: { sort: "asc", nulls: "first" } }, { id: "asc" }],
  });
  const startedAt = Date.now();
  const { results, processedCount } = await processInBatches(users, BATCH_SIZE, async user => {
    const result = await importRanksForUser(user);
    await prisma.user.update({ where: { id: user.id }, data: { gameRankImportCheckedAt: new Date() } });
    return result;
  }, {
    shouldContinue: () => Date.now() - startedAt < TIME_BUDGET_MS,
  });
  const imported = results.reduce((count, result) => count + (result.status === "fulfilled" ? result.value.imported : 0), 0);
  const failed = results.filter(result => result.status === "rejected").length;
  return NextResponse.json({ enabled: true, total: users.length, processed: processedCount, imported, failed });
}
