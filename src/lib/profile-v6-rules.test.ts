import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { nightLabel, profileRewards, topGamesPlayed, xpBySession } from "./profile-v6-rules";

const badge = (id: string, type: string, count: number, active = true) => ({ id, name: id, description: `règle ${id}`, active, criteria: { type, count } });

describe("profileRewards", () => {
  it("donne la vraie progression, bornée, et ne marque obtenu que ce qui l'est en base", () => {
    const rewards = profileRewards(
      [badge("a", "SESSIONS_PARTICIPATED", 15), badge("b", "CHALLENGES_COMPLETED", 5), badge("c", "VOTES_CAST", 10)],
      new Set(["a"]),
      { sessionsParticipated: 18, challengesCompleted: 3, votesCast: 12 },
    );
    expect(rewards.map(({ id, unlocked, progress }) => [id, unlocked, progress?.done, progress?.total])).toEqual([["a", true, 15, 15], ["c", false, 10, 10], ["b", false, 3, 5]]);
  });

  it("n'invente aucun compteur : badge désactivé, statistique non lue, critère inconnu, vide ou nul", () => {
    const rewards = profileRewards(
      [badge("off", "SESSIONS_PARTICIPATED", 5, false), badge("album", "ALBUMS_COMPLETED", 1), badge("inconnu", "AUTRE", 3), badge("zero", "VOTES_CAST", 0), { ...badge("nul", "", 1), criteria: null }],
      new Set(), { sessionsParticipated: 2, votesCast: 1 },
    );
    expect(rewards).toHaveLength(5);
    expect(rewards.every(({ progress, unlocked }) => progress === null && !unlocked)).toBe(true);
    expect(rewards.filter(({ open }) => !open).map(({ id }) => id)).toEqual(["off"]);
  });
});

it("xpBySession additionne tous les gains d'une soirée, récompenses comprises", () => {
  const xp = xpBySession([{ sourceId: "s1", amount: 50 }, { sourceId: "s1", amount: 90 }, { sourceId: "s1:mvp", amount: 20 }, { sourceId: "s2", amount: -10 }]);
  expect([...xp]).toEqual([["s1", 160], ["s2", -10]]);
});

it("topGamesPlayed compte les soirées, ignore les jeux non renseignés et reste vide sans résultat", () => {
  const night = (gameId: string | null, gameName: string | null = gameId) => ({ gameId, gameName });
  expect(topGamesPlayed([night("a"), night("b"), night("b"), night(null), night("c"), night("d")])).toEqual([{ id: "b", name: "b", nights: 2 }, { id: "a", name: "a", nights: 1 }, { id: "c", name: "c", nights: 1 }]);
  expect(topGamesPlayed([])).toEqual([]);
});

it("nightLabel ajoute l'année quand ce n'est pas celle en cours", () => {
  const now = new Date("2026-12-23T12:00:00Z");
  expect(nightLabel(new Date("2026-12-19T20:00:00Z"), now)).toBe("Samedi 19 décembre");
  expect(nightLabel(new Date("2025-12-19T20:00:00Z"), now)).toBe("Vendredi 19 décembre 2025");
});
