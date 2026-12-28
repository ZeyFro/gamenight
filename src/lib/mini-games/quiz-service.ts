import { scopedTransactionPrisma } from "@/lib/community-scoped-client";
import { ensureMissionsDrawn, trackMissionProgress } from "@/lib/missions/hooks";
import { prisma } from "@/lib/prisma";
import type { SessionMember } from "@/lib/session-member";
import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";
import { isMiniGamesEnabled } from "./config";
import { visiblePlayers, type Player } from "./players";
import { QUIZ_BANK } from "./questions";
import { dailyQuiz, QUIZ_QUESTIONS_PER_DAY } from "./rules";

/** Quiz du jour (heure de Paris). Appelé après contrôle de la session : `member` est un membre ACTIF déjà vérifié. */

const scoped = (communityId: string) => scopedTransactionPrisma(prisma, { communityIds: [communityId], includesDefault: false });

export interface AnsweredQuestion {
  text: string;
  options: string[];
  choice: number;
  correctChoice: number;
}

export interface QuizScreen {
  day: string;
  total: number;
  answered: AnsweredQuestion[];
  /** La question en cours, SANS la bonne réponse ; `null` quand le quiz du jour est fini. */
  current: { position: number; text: string; options: string[] } | null;
  /** Joueurs du serveur qui ont fini le quiz du jour. */
  ranking: (Player & { score: number; me: boolean })[];
}

export async function readQuiz({ userId, communityId }: SessionMember, now = new Date()): Promise<QuizScreen> {
  const day = getTowerParisDayKey(now);
  const scopedDb = scoped(communityId);
  const rows = await scopedDb.gameQuizAnswer.findMany({
    where: { communityId, dayKey: day },
    select: { userId: true, position: true, questionId: true, choice: true, correct: true },
    orderBy: { position: "asc" },
  });
  const quiz = dailyQuiz(QUIZ_BANK, communityId, day);
  const byId = new Map(QUIZ_BANK.map((q) => [q.id, q]));
  const mine = rows.filter((row) => row.userId === userId);
  const answered = mine.flatMap((row): AnsweredQuestion[] => {
    const question = byId.get(row.questionId);
    if (!question) return [];
    const { choices } = dailyQuiz([question], communityId, day)[0];
    return [{ text: question.text, options: choices.map((i) => question.options[i]), choice: row.choice, correctChoice: choices.indexOf(0) }];
  });
  const next = quiz[mine.length];
  const current = next ? { position: mine.length, text: next.question.text, options: next.choices.map((i) => next.question.options[i]) } : null;

  const tally = new Map<string, { count: number; score: number }>();
  for (const row of rows) {
    const entry = tally.get(row.userId) ?? { count: 0, score: 0 };
    tally.set(row.userId, { count: entry.count + 1, score: entry.score + (row.correct ? 1 : 0) });
  }
  const finished = [...tally].filter(([, entry]) => entry.count === QUIZ_QUESTIONS_PER_DAY);
  const players = await visiblePlayers(communityId, finished.map(([id]) => id).filter((id) => id !== userId));
  if (finished.some(([id]) => id === userId)) players.set(userId, { id: userId, name: "Toi", avatar: null });
  const ranking = finished
    .flatMap(([id, { score }]) => {
      const player = players.get(id);
      return player ? [{ ...player, score, me: id === userId }] : [];
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "fr"));
  return { day, total: quiz.length, answered, current, ranking };
}

/**
 * Enregistre UNE réponse. La question vient du serveur (jour + position), jamais du navigateur. La clé primaire fait qu'une seule réponse
 * compte : un second envoi (double clic, deux onglets) ne change rien.
 */
export async function answerQuiz(
  { userId, communityId }: SessionMember, { day, position, choice }: { day: string; position: number; choice: number }, now = new Date(),
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isMiniGamesEnabled()) return { ok: false, error: "Cette fonction n'est pas encore ouverte." };
  if (day !== getTowerParisDayKey(now)) return { ok: false, error: "Un nouveau quiz a commencé : recharge la page." };
  const item = dailyQuiz(QUIZ_BANK, communityId, day)[position];
  if (!item) return { ok: false, error: "Cette question n'existe pas." };
  const scopedDb = scoped(communityId);
  // Pas de saut de question : toutes les précédentes doivent être répondues.
  const before = await scopedDb.gameQuizAnswer.count({ where: { communityId, userId, dayKey: day, position: { lt: position } } });
  if (before !== position) return { ok: false, error: "Réponds d'abord à la question précédente." };
  const last = position === QUIZ_QUESTIONS_PER_DAY - 1;
  // Tirage AVANT la dernière réponse : une fois le quiz fini, la mission ne serait plus proposée.
  if (last) await ensureMissionsDrawn("quiz-draw", userId, communityId, now);
  const { count } = await scopedDb.gameQuizAnswer.createMany({
    data: [{ communityId, userId, dayKey: day, position, questionId: item.question.id, choice, correct: item.choices[choice] === 0 }],
    skipDuplicates: true,
  });
  if (last && count === 1) await trackMissionProgress("quiz-finished", userId, communityId, "QUIZ_FINISHED", 1, now);
  return { ok: true };
}
