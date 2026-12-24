import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { craftProgress } from "@/lib/tcg/craft-progress";
import { CARD_RELEASES, upcomingReleases } from "@/lib/tcg/release-calendar";

it("jauge : fabrications prêtes et reste vers la suivante", () => {
  expect(craftProgress(0, 10)).toEqual({ ready: 0, toward: 0, cost: 10, percent: 0 });
  expect(craftProgress(9, 10)).toEqual({ ready: 0, toward: 9, cost: 10, percent: 90 });
  expect(craftProgress(23, 10)).toEqual({ ready: 2, toward: 3, cost: 10, percent: 30 });
});

it("calendrier : « bientôt » sans date, une date passée redevient « bientôt », les datées d'abord", () => {
  const releases = [{ title: "A", kind: "game" }, { title: "B", kind: "game", date: "2027-02-01" }, { title: "C", kind: "game", date: "2027-01-01" }, { title: "D", kind: "cards", date: "2027-01-15" }] as const;
  expect(upcomingReleases(releases, [], "2027-01-15").map(({ title, date }) => [title, date])).toEqual([["D", "2027-01-15"], ["B", "2027-02-01"], ["A", null], ["C", null]]);
  expect(upcomingReleases(releases, [" a ", "D"], "2026-12-01").map((release) => release.title)).toEqual(["C", "D", "B"]);
});

it("calendrier livré : aucun doublon, dates bien formées", () => {
  expect(new Set(CARD_RELEASES.map((release) => release.kind + release.title)).size).toBe(CARD_RELEASES.length);
  for (const { date } of CARD_RELEASES) if (date) expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

it("la garantie ne touche pas au tirage : ni les règles ni l'ouverture ne la lisent", () => {
  for (const file of ["booster-rules", "booster-service"]) expect(readFileSync(`src/lib/tcg/${file}.ts`, "utf8")).not.toMatch(/pity/i);
});

it("v6-complements.css ne vise que des classes v6 sous la V5", () => {
  const css = readFileSync("src/components/v6/v6-complements.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [selector] of css.matchAll(/[^{}]+(?=\{)/g)) expect(selector.trim()).toMatch(/^html\.gn-v5 .*\.v6-/);
});
