"use server";

import { revalidatePath } from "next/cache";
import { isMiniGamesEnabled } from "@/lib/mini-games/config";
import { cancelDuel, createDuel, playDuel } from "@/lib/mini-games/duel-service";
import { answerQuiz } from "@/lib/mini-games/quiz-service";
import { duelCreateSchema, duelIdSchema, duelOrderSchema, quizAnswerSchema } from "@/lib/mini-games/rules";
import { runMemberAction, type ActionResult } from "@/lib/session-member";

type Result = ActionResult<object>;

/** La page se relit après chaque envoi, réussi ou non (un duel annulé par l'autre disparaît). */
function refresh(path: string, result: Result): Result {
  revalidatePath(path);
  return result;
}

export async function answerQuizAction(day: string, position: number, choice: number): Promise<Result> {
  const result = await runMemberAction(
    { name: "miniQuizAnswer", enabled: isMiniGamesEnabled(), schema: quizAnswerSchema, input: { day, position, choice }, rateLimit: { limit: 30 } },
    (member, input) => answerQuiz(member, input),
  );
  return refresh("/mini-jeux/quiz", result);
}

export async function createDuelAction(opponentId: string): Promise<Result> {
  const result = await runMemberAction(
    { name: "miniDuelCreate", enabled: isMiniGamesEnabled(), schema: duelCreateSchema, input: { opponentId } },
    (member, input) => createDuel(member, input.opponentId),
  );
  return refresh("/mini-jeux/duel", result);
}

export async function playDuelAction(duelId: string, order: number[]): Promise<Result> {
  const result = await runMemberAction(
    { name: "miniDuelPlay", enabled: isMiniGamesEnabled(), schema: duelOrderSchema, input: { duelId, order } },
    (member, input) => playDuel(member, input.duelId, input.order),
  );
  return refresh("/mini-jeux/duel", result);
}

export async function cancelDuelAction(duelId: string): Promise<Result> {
  const result = await runMemberAction(
    { name: "miniDuelCancel", enabled: isMiniGamesEnabled(), schema: duelIdSchema, input: { duelId } },
    (member, input) => cancelDuel(member, input.duelId),
  );
  return refresh("/mini-jeux/duel", result);
}
