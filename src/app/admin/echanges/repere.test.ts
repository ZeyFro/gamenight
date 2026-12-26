import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Le layout et le cadre V6 posent déjà le repère « contenu principal ».
it("la modération des échanges n'ajoute pas un second <main>", () => {
  expect(readFileSync("src/app/admin/echanges/page.tsx", "utf8")).not.toMatch(/<main[\s>]/);
});
