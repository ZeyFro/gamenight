import type { CardRarity } from "@prisma/client";
import { createHash } from "node:crypto";
import { z } from "zod";

/** Règles pures des mini-jeux (J01). Aucun gain, aucune mise : rien ici ne touche à l'XP ni aux inventaires. */

export const QUIZ_QUESTIONS_PER_DAY = 5;
export const DUEL_HAND_SIZE = 3;
export const DUEL_DAILY_LIMIT = 10;

export const quizAnswerSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  position: z.number().int().min(0).max(QUIZ_QUESTIONS_PER_DAY - 1),
  choice: z.number().int().min(0).max(3),
});
/** Alphabet des identifiants de la base : un caractère nul ou de contrôle est refusé ici, pas par PostgreSQL (erreur 500). */
const duelId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const duelCreateSchema = z.object({ opponentId: duelId });
/** Ordre de jeu : une permutation des positions de la main. */
export const duelOrderSchema = z.object({
  duelId,
  order: z.array(z.number().int().min(0).max(DUEL_HAND_SIZE - 1)).length(DUEL_HAND_SIZE).refine((order) => new Set(order).size === DUEL_HAND_SIZE),
});
export const duelIdSchema = z.object({ duelId });

const rank = (seed: string) => createHash("sha256").update(seed).digest("hex");

/**
 * Quiz d'un serveur pour un jour de Paris : les mêmes questions, dans le même ordre, pour tous ses membres. La banque, dans un ordre propre
 * au serveur, défile de 5 questions par jour et reboucle : tant qu'elle ne change pas, une question ne revient pas avant
 * `Math.floor(banque / 5)` jours, sans rien lire en base. `choices[i]` est l'index dans `options` de la i-ème réponse affichée,
 * pour que la bonne réponse ne soit pas toujours à la même place.
 */
export function dailyQuiz<Q extends { id: string; options: readonly string[] }>(bank: readonly Q[], communityId: string, dayKey: string): { question: Q; choices: number[] }[] {
  const seed = `${communityId}:${dayKey}`;
  const order = [...bank].sort((a, b) => rank(`${communityId}:${a.id}`).localeCompare(rank(`${communityId}:${b.id}`)));
  // `dayKey` est déjà le jour de Paris : lu en UTC, il donne un numéro de jour sans trou ni doublon aux changements d'heure.
  const start = (Date.parse(`${dayKey}T00:00:00Z`) / 86_400_000) * QUIZ_QUESTIONS_PER_DAY;
  return Array.from({ length: Math.min(QUIZ_QUESTIONS_PER_DAY, order.length) }, (_, i) => order[(start + i) % order.length]).map((question) => ({
    question,
    choices: question.options.map((_, i) => i).sort((a, b) => rank(`${seed}:${question.id}:${a}`).localeCompare(rank(`${seed}:${question.id}:${b}`))),
  }));
}

/** Du plus faible au plus fort. */
const RARITY_POWER: Readonly<Record<CardRarity, number>> = { COMMON: 1, RARE: 2, EPIC: 3, LEGENDARY: 4, MYTHIC: 5, SUMMIT: 6 };

export type RoundWinner = "challenger" | "opponent" | "draw";

/** Manche par manche : la carte la plus rare gagne, à rareté égale la manche est nulle. */
export function duelResult(
  challenger: { rarities: readonly CardRarity[]; order: readonly number[] },
  opponent: { rarities: readonly CardRarity[]; order: readonly number[] },
): { rounds: RoundWinner[]; winner: RoundWinner } {
  const rounds = challenger.order.map((slot, i): RoundWinner => {
    const gap = RARITY_POWER[challenger.rarities[slot]] - RARITY_POWER[opponent.rarities[opponent.order[i]]];
    return gap > 0 ? "challenger" : gap < 0 ? "opponent" : "draw";
  });
  const score = rounds.filter((r) => r === "challenger").length - rounds.filter((r) => r === "opponent").length;
  return { rounds, winner: score > 0 ? "challenger" : score < 0 ? "opponent" : "draw" };
}
