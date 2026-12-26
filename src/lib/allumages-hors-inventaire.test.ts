import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Ces interrupteurs sont lus par paramètre (`env.X`) : la garde générale ne les voit pas (#1162).
it.each(["SEASON_THEME_ENABLED", "ASSISTANT_ENABLED", "CARD_EXCLUSIVE_UNLOCK_ENABLED", "CARD_RARITY_FX_ENABLED"])("%s est décrit dans docs/ALLUMAGES.md", (name) => {
  expect(readFileSync("docs/ALLUMAGES.md", "utf8")).toContain(`| \`${name}\` |`);
});
