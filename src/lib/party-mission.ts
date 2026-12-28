import { prisma } from "@/lib/prisma";
import { scopedPrismaForCommunity } from "@/lib/community-scoped-client";
import { isMissionsEnabled } from "@/lib/missions/config";
import { runMissionsHook, trackMissionProgress } from "@/lib/missions/hooks";

/**
 * Mission « avec des potes » : une partie compte UNE fois par joueur, jeu et jour, qu'elle soit vue par Steam (R02), par le
 * vocal Discord (R03 hors soirée) ou les deux. La ligne `PartyMissionClaim` fait foi. Jamais bloquant pour l'appelant.
 */
export async function claimPartyMission(
  label: string, userId: string, communityId: string, dayKey: string, game: { gameId: string } | { steamAppId: number }, now: Date,
): Promise<void> {
  if (!isMissionsEnabled()) return;
  await runMissionsHook(label, undefined, async () => {
    const gameId = "gameId" in game
      ? game.gameId
      : (await prisma.game.findUnique({ where: { steamAppId: game.steamAppId }, select: { id: true } }))?.id;
    const gameKey = gameId ? `game:${gameId}` : `steam:${"steamAppId" in game ? game.steamAppId : ""}`;
    const scopedDb = scopedPrismaForCommunity(communityId);
    const claim = await scopedDb.partyMissionClaim.createMany({ data: [{ communityId, userId, dayKey, gameKey }], skipDuplicates: true });
    if (claim.count === 1) await trackMissionProgress(label, userId, communityId, "STEAM_PARTY", 1, now);
  });
}
