import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Deux repères « complémentaires » sur la page (menu latéral et encart) : l'encart doit porter un nom (axe landmark-unique).
it("l'encart de la boîte à idées porte un nom pour les lecteurs d'écran", () => {
  expect(readFileSync("src/components/v6/V6Ideas.tsx", "utf8")).toMatch(/<aside [^>]*aria-labelledby="idea-pitch"[^>]*>\s*<h2 id="idea-pitch"/);
});
