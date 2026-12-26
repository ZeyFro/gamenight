// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import confetti from "canvas-confetti";
import { PodiumConfetti } from "./PodiumConfetti";

vi.mock("canvas-confetti", () => ({ default: vi.fn() }));

let reduced = false;
beforeEach(() => {
  reduced = false;
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => { run(); return 1; });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(confetti).mockClear();
  delete document.documentElement.dataset.gnVictory;
});

/** Options du premier tir avec ce choix de victoire (`undefined` : interrupteur éteint). */
function shot(victory?: string) {
  vi.mocked(confetti).mockClear();
  if (victory) document.documentElement.dataset.gnVictory = victory;
  render(<PodiumConfetti />);
  cleanup();
  return vi.mocked(confetti).mock.calls[0]?.[0];
}

it("interrupteur éteint : la pluie d'origine, même animations réduites", () => {
  reduced = true;
  expect(shot()).toMatchObject({ particleCount: 40, gravity: 0.5 });
});

it("interrupteur allumé : le choix de victoire est suivi", () => {
  expect(shot("classique")).toMatchObject({ particleCount: 40 });
  expect(shot("etoiles")).toMatchObject({ shapes: ["star"] });
  expect(shot("aucune")).toBeUndefined();
  reduced = true;
  expect(shot("classique")).toBeUndefined();
  expect(shot("etoiles")).toBeUndefined();
});
