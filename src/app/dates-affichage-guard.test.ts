import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** #1190 : trois défauts d'affichage des soirées. */
const src = path.resolve(__dirname, "..");
const read = (file: string) => readFileSync(path.join(src, file), "utf8");

describe("affichage des soirées (#1190)", () => {
  it("aucune date en `capitalize` (« Samedi 2 Janvier À 15:25 ») : seulement la première lettre", () => {
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"));
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((file) => /(?<=[\s"'`])capitalize(?=[\s"'`}])/.test(read(file)))).toEqual([]);
    expect(read("app/refonte.css")).not.toMatch(/\.gn-calendar-agenda h3 \{[^}]*capitalize/);
  });

  it("les rappels suivent la largeur de leur colonne et le bouton « Voter » ne colle pas au compteur", () => {
    expect(read("components/ReminderTimingsField.tsx")).toContain("repeat(auto-fill,minmax(8.5rem,1fr))");
    expect(read("components/VoteButton.tsx")).toContain("justify-between gap-3");
  });
});
