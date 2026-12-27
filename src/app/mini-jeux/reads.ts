import "server-only";
import { isMiniGamesEnabled } from "@/lib/mini-games/config";
import { readDuels, type DuelScreen } from "@/lib/mini-games/duel-service";
import { readQuiz, type QuizScreen } from "@/lib/mini-games/quiz-service";
import { readAsMember, type ScreenState } from "@/lib/session-member";

/** Interrupteur puis session vérifiés ici ; le membre et le serveur sont toujours ceux de la session. */
export async function getQuizScreen(): Promise<ScreenState<QuizScreen>> {
  return readAsMember(isMiniGamesEnabled(), (member) => readQuiz(member));
}

export async function getDuelScreen(): Promise<ScreenState<DuelScreen>> {
  return readAsMember(isMiniGamesEnabled(), readDuels);
}
