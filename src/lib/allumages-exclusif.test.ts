import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// La garde générale ne voit que `process.env.X_ENABLED` : celui-ci est lu par paramètre (#1162).
it("CARD_EXCLUSIVE_UNLOCK_ENABLED est dans l'inventaire de docs/ALLUMAGES.md", () => {
  expect(readFileSync("docs/ALLUMAGES.md", "utf8")).toContain("| `CARD_EXCLUSIVE_UNLOCK_ENABLED` |");
});
