import { expect, it } from "vitest";
import { MAIN, SUMMIT_TOP, light, project, screenY, summitView } from "./terrain";

it("la cime est le point le plus haut, au centre", () => {
  const top = MAIN.height(SUMMIT_TOP.x, SUMMIT_TOP.z);
  for (let x = MAIN.x0; x <= MAIN.x1; x += 0.1) for (let z = MAIN.z0; z <= MAIN.z1; z += 0.1) expect(MAIN.height(x, z)).toBeLessThanOrEqual(top + 0.05);
});

it("le relief est éclairé : à l'aube la face gauche est plus claire et plus chaude que la droite, et la cime tient à l'écran", () => {
  const lit = light({ ...MAIN, cell: 0.08 });
  for (const [w, h] of [[195, 422], [480, 333]]) {
    const view = summitView(w, h);
    const image = project(lit, view).dawn;
    const summit = screenY(view, MAIN.height(0, 10), 10);
    expect(summit).toBeGreaterThan(h * 0.1);
    expect(summit).toBeLessThan(h * 0.45);
    // Ciel transparent au-dessus de la cime.
    expect(image[(Math.floor(summit / 2) * w + Math.floor(w / 2)) * 4 + 3]).toBe(0);
    const face = (from: number, to: number) => {
      let red = 0;
      let n = 0;
      for (let y = Math.ceil(summit) + 6; y < summit + h * 0.18; y++)
        for (let x = Math.floor(w / 2 + w * from); x < w / 2 + w * to; x++) {
          const at = (y * w + x) * 4;
          if (image[at + 3] === 255) {
            red += image[at];
            n++;
          }
        }
      expect(n).toBeGreaterThan(20);
      return red / n;
    };
    expect(face(-0.16, -0.03)).toBeGreaterThan(face(0.03, 0.16) * 1.25);
  }
});
