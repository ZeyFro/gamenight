"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/current-user";
import { checkRateLimit } from "@/lib/rate-limit";
import { changeSessionSeat, type SeatResult } from "@/lib/session-seats";
import { withdrawSessionParticipation } from "@/lib/session-applications";
import { logger } from "@/lib/logger";

const schema = z.object({ sessionId: z.string().min(1).max(128), command: z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["join", "leave", "refresh"]) }),
  z.object({ kind: z.literal("capacity"), capacity: z.number().int().min(1).max(100) }),
]) });
export async function sessionSeatAction(input: unknown): Promise<SeatResult | { ok: false; error: "authentication" | "rate_limited" | "unavailable" }> {
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) return { ok: false, error: "authentication" };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "capacity" };
  if (!checkRateLimit(user.id, "sessionSeat", { limit: 12 })) return { ok: false, error: "rate_limited" };
  try {
    const result: SeatResult = parsed.data.command.kind === "leave"
      ? await withdrawSessionParticipation(user.id, parsed.data.sessionId).then(outcome => outcome.ok
        ? { ok: true as const, status: "DECLINED" as const }
        : { ok: false as const, error: outcome.reason === "closed" ? "closed" as const : outcome.reason === "unavailable" ? "disabled" as const : "access" as const })
      : await changeSessionSeat(user.id, parsed.data.sessionId, parsed.data.command);
    if (result.ok) {
      revalidatePath(`/sessions/${parsed.data.sessionId}`);
      revalidatePath(`/sessions/${parsed.data.sessionId}/resultats`);
      revalidatePath("/sessions");
    }
    return result;
  } catch (error) {
    logger.error("session-seats", error, { userId: user.id, sessionId: parsed.data.sessionId });
    return { ok: false, error: "unavailable" };
  }
}
