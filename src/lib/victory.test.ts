// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import confetti from "canvas-confetti";
import { playVictory } from "./victory";

vi.mock("canvas-confetti", () => ({ default: vi.fn() }));

let reduced = false;
beforeEach(() => {
  reduced = false;
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.mocked(confetti).mockClear();
});

it("chaque animation a son dessin, « Aucune » ne joue rien", () => {
  expect(playVictory("classique")).toBe(true);
  expect(confetti).toHaveBeenCalledTimes(1);
  expect(playVictory("etoiles")).toBe(true);
  expect(vi.mocked(confetti).mock.calls[1][0]).toMatchObject({ shapes: ["star"] });
  playVictory("feux");
  vi.runAllTimers();
  expect(confetti).toHaveBeenCalledTimes(5);
  expect(playVictory("aucune")).toBe(false);
  expect(confetti).toHaveBeenCalledTimes(5);
});

it("animations réduites : rien ne bouge", () => {
  reduced = true;
  for (const id of ["classique", "feux", "etoiles"] as const) expect(playVictory(id)).toBe(false);
  vi.runAllTimers();
  expect(confetti).not.toHaveBeenCalled();
});
