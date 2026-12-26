import { prisma } from "@/lib/prisma";
import { rouletteCancelReason } from "@/lib/roulette-draw";
import { wallClockNow } from "@/lib/wallclock";

/** Reçu de l'annulation par le créateur, gardé dans `CreationIntent` (aucune colonne sur `Roulette`). */
export const rouletteCancelReceipt = (actorId: string, rouletteId: string) => ({ actorId, kind: "ROULETTE_CANCEL", key: rouletteId });

/** Motif d'une roulette terminée sans soirée : le geste du créateur l'emporte sur la date, qui passe ensuite (#1166). */
export async function loadRouletteCancelReason(roulette: { id: string; createdById: string; scheduledAt: Date }, entrants: number): Promise<string> {
  const byCreator = await prisma.creationIntent.findUnique({ where: { actorId_kind_key: rouletteCancelReceipt(roulette.createdById, roulette.id) } });
  return byCreator ? "annulée par son créateur" : rouletteCancelReason(entrants, roulette.scheduledAt <= wallClockNow());
}
