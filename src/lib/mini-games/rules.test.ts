import { describe, expect, it } from "vitest";
import { getTowerParisDayKey } from "@/lib/tower-challenge-rules";
import { isMiniGamesEnabled } from "./config";
import { QUIZ_BANK } from "./questions";
import { dailyQuiz, duelOrderSchema, duelResult, quizAnswerSchema, QUIZ_QUESTIONS_PER_DAY, duelCreateSchema, duelIdSchema } from "./rules";

describe("mini-jeux, règles pures", () => {
  it("n'est allumé qu'avec la valeur exacte", () => {
    expect(isMiniGamesEnabled({})).toBe(false);
    expect(isMiniGamesEnabled({ MINI_GAMES_ENABLED: "1" })).toBe(false);
    expect(isMiniGamesEnabled({ MINI_GAMES_ENABLED: "true" })).toBe(true);
  });

  it("la banque a des identifiants uniques et 4 réponses distinctes par question", () => {
    expect(new Set(QUIZ_BANK.map((q) => q.id)).size).toBe(QUIZ_BANK.length);
    expect(new Set(QUIZ_BANK.map((q) => q.text)).size).toBe(QUIZ_BANK.length);
    for (const q of QUIZ_BANK) {
      expect(new Set(q.options).size, q.id).toBe(4);
      expect(q.id.length).toBeLessThanOrEqual(40);
    }
  });

  it("le quiz est le même pour un serveur et un jour, et change sinon", () => {
    const ids = (community: string, day: string) => dailyQuiz(QUIZ_BANK, community, day).map((i) => i.question.id);
    const today = ids("serveur-a", "2030-01-01");
    expect(today).toHaveLength(QUIZ_QUESTIONS_PER_DAY);
    expect(new Set(today).size).toBe(QUIZ_QUESTIONS_PER_DAY);
    expect(ids("serveur-a", "2030-01-01")).toEqual(today);
    expect(ids("serveur-a", "2030-01-02")).not.toEqual(today);
    expect(ids("serveur-b", "2030-01-01")).not.toEqual(today);
  });

  it("une question ne revient pas avant plusieurs jours, changements d'heure de Paris compris", () => {
    const gap = Math.floor(QUIZ_BANK.length / QUIZ_QUESTIONS_PER_DAY);
    expect(gap).toBeGreaterThanOrEqual(14);
    // Un an de jours de Paris consécutifs, pris à 23 h 30 UTC (déjà le lendemain à Paris), passages à l'heure d'été et d'hiver compris.
    const days = Array.from({ length: 400 }, (_, i) => getTowerParisDayKey(new Date(Date.UTC(2030, 0, 1, 23, 30) + i * 86_400_000)));
    const lastSeen = new Map<string, number>();
    days.forEach((day, i) => {
      for (const { question } of dailyQuiz(QUIZ_BANK, "serveur", day)) {
        const previous = lastSeen.get(question.id);
        if (previous !== undefined) expect(i - previous, `${question.id} le ${day}`).toBeGreaterThanOrEqual(gap);
        lastSeen.set(question.id, i);
      }
    });
    expect(lastSeen.size).toBe(QUIZ_BANK.length);
  });

  it("la bonne réponse n'est pas toujours à la même place", () => {
    const places = new Set(QUIZ_BANK.map((q) => dailyQuiz([q], "serveur", "2030-01-01")[0].choices.indexOf(0)));
    expect(places.size).toBeGreaterThan(1);
  });

  it("la carte la plus rare gagne la manche, le plus de manches gagne le duel", () => {
    const result = duelResult(
      { rarities: ["COMMON", "EPIC", "SUMMIT"], order: [2, 1, 0] },
      { rarities: ["RARE", "EPIC", "MYTHIC"], order: [2, 1, 0] },
    );
    expect(result).toEqual({ rounds: ["challenger", "draw", "opponent"], winner: "draw" });
    expect(duelResult({ rarities: ["RARE", "RARE", "COMMON"], order: [0, 1, 2] }, { rarities: ["COMMON", "COMMON", "LEGENDARY"], order: [0, 1, 2] }).winner).toBe("challenger");
    expect(duelResult({ rarities: ["COMMON", "COMMON", "COMMON"], order: [0, 1, 2] }, { rarities: ["RARE", "COMMON", "COMMON"], order: [0, 1, 2] }).winner).toBe("opponent");
  });

  it("refuse les valeurs falsifiées", () => {
    for (const order of [[0, 0, 1], [0, 1], [0, 1, 3], [0, 1, 2, 0]]) expect(duelOrderSchema.safeParse({ duelId: "d", order }).success).toBe(false);
    expect(duelOrderSchema.safeParse({ duelId: "d", order: [2, 0, 1] }).success).toBe(true);
    for (const input of [{ day: "2030-01-01", position: 5, choice: 0 }, { day: "2030-01-01", position: 0, choice: 4 }, { day: "hier", position: 0, choice: 0 }]) {
      expect(quizAnswerSchema.safeParse(input).success).toBe(false);
    }
  });
});

describe("identifiants des duels", () => {
  it("refuse un caractère nul, que PostgreSQL ferait échouer en 500", () => {
    expect(duelIdSchema.safeParse({ duelId: "a\u0000" }).success).toBe(false);
    expect(duelCreateSchema.safeParse({ opponentId: "a\u0000" }).success).toBe(false);
    expect(duelOrderSchema.safeParse({ duelId: "a\u0000", order: [0, 1, 2] }).success).toBe(false);
    expect(duelIdSchema.safeParse({ duelId: "cm_ok-1" }).success).toBe(true);
  });
});
