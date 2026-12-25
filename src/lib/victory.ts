import confetti from "canvas-confetti";
import { isMotionReduced } from "@/lib/booster-preferences";
import type { VictoryId } from "@/lib/app-style";

const COLORS = ["#8b5cf6", "#a78bfa", "#facc15", "#f8fafc"];

/** Joue l'animation de victoire choisie. `false` : rien ne bouge (« Aucune » ou animations réduites). */
export function playVictory(id: VictoryId): boolean {
  if (id === "aucune" || isMotionReduced()) return false;
  if (id === "feux") {
    [0.22, 0.78, 0.5].forEach((x, i) => setTimeout(() => {
      void confetti({ particleCount: 70, spread: 360, startVelocity: 26, gravity: 0.7, ticks: 110, origin: { x, y: 0.28 + i * 0.07 }, colors: COLORS });
    }, i * 320));
  } else if (id === "etoiles") {
    void confetti({ particleCount: 70, spread: 140, startVelocity: 24, gravity: 0.55, ticks: 260, shapes: ["star"], scalar: 1.3, origin: { y: -0.05 }, colors: ["#facc15", "#fde68a", "#f8fafc"] });
  } else {
    void confetti({ particleCount: 140, spread: 75, origin: { y: 0.6 }, colors: COLORS });
  }
  return true;
}
