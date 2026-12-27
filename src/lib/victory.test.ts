// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import confetti from "canvas-confetti";
import { launchFireworks } from "./fireworks";
import { playVictory } from "./victory";

vi.mock("canvas-confetti", () => ({ default: vi.fn() }));
vi.mock("./fireworks", () => ({ launchFireworks: vi.fn() }));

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
  vi.mocked(launchFireworks).mockClear();
});

it("chaque animation a son dessin, « Aucune » ne joue rien", () => {
  expect(playVictory("classique")).toBe(true);
  expect(confetti).toHaveBeenCalledTimes(1);
  expect(playVictory("etoiles")).toBe(true);
  expect(vi.mocked(confetti).mock.calls[1][0]).toMatchObject({ shapes: ["star"] });
  expect(playVictory("feux")).toBe(true);
  expect(launchFireworks).toHaveBeenCalledTimes(1);
  expect(confetti).toHaveBeenCalledTimes(2);
  expect(playVictory("aucune")).toBe(false);
  expect(confetti).toHaveBeenCalledTimes(2);
});

it("animations réduites : rien ne bouge", () => {
  reduced = true;
  for (const id of ["classique", "feux", "etoiles"] as const) expect(playVictory(id)).toBe(false);
  vi.runAllTimers();
  expect(confetti).not.toHaveBeenCalled();
  expect(launchFireworks).not.toHaveBeenCalled();
});
