// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { SHOW_SECONDS, createShow, launchFireworks } from "./fireworks";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const half = () => 0.5;
const run = (show: ReturnType<typeof createShow>, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) show.step(1 / 60);
};

it("la fusée monte depuis le bas avec sa traînée, puis explose en gerbe", () => {
  const show = createShow(400, 800, half);
  const [rocket] = show.rockets;
  run(show, 0.2);
  const low = rocket.y;
  expect(low).toBeLessThan(800);
  expect(show.sparks.length).toBeGreaterThan(0); // la traînée
  run(show, 0.4);
  expect(rocket.y).toBeLessThan(low);
  expect(rocket.done).toBe(false);
  run(show, 0.45);
  expect(rocket.done).toBe(true);
  expect(rocket.y).toBeCloseTo(rocket.top, 0);
  const burst = show.sparks.filter((s) => s.color === rocket.color);
  expect(burst.length).toBeGreaterThan(60);
  // Dans toutes les directions.
  expect(burst.some((s) => s.vx > 0 && s.vy < 0)).toBe(true);
  expect(burst.some((s) => s.vx < 0 && s.vy > 0)).toBe(true);
});

it("les gerbes retombent, et tout est fini avant la limite", () => {
  const show = createShow(400, 800, half);
  run(show, 2.2);
  const falling = show.sparks.filter((s) => s.age > 0.8);
  expect(falling.length).toBeGreaterThan(0);
  expect(falling.filter((s) => s.vy > 0).length).toBeGreaterThan(falling.length / 2);
  run(show, SHOW_SECONDS - 2.2);
  expect(show.rockets.every((r) => r.done)).toBe(true);
  expect(show.done).toBe(true);
});

it("une seule couche à la fois, sans bloquer les clics, retirée même si aucune image ne passe", () => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ setTransform: () => undefined } as never);
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  launchFireworks();
  launchFireworks();
  const layers = document.querySelectorAll<HTMLElement>("[data-gn-fireworks]");
  expect(layers).toHaveLength(1);
  expect(layers[0].style.pointerEvents).toBe("none");
  expect(layers[0].getAttribute("aria-hidden")).toBe("true");
  vi.advanceTimersByTime((SHOW_SECONDS + 1) * 1000);
  expect(document.querySelector("[data-gn-fireworks]")).toBeNull();
  vi.unstubAllGlobals();
});
