import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

// Script lancé à la main : sans ce contrôle, un texte déplacé ne se voit qu'au prochain lancement.
it("les mutations de badges visent toujours un texte présent une seule fois", () => {
  const { status, stdout } = spawnSync(process.execPath, ["scripts/verify-community-progression-mutations.mjs", "--check", "^badge-"], { encoding: "utf8" });
  expect(stdout).toContain("introuvables ou ambiguës : aucune");
  expect(status).toBe(0);
});
