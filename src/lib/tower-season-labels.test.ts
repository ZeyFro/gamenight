import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { currentSeasonHeading, getTowerSchoolSeason, pastSeasonHeading } from "@/lib/tower-challenge-seasons";

/**
 * Audit visuel du 23/11/2026 (A04) : l'accueil annonçait « S3 · 2026 » pendant qu'une page The Tower montrait
 * « Été · 2026 » sans dire qu'il s'agissait d'une saison terminée. Une seule saison en cours, partout : celle du
 * calendrier Tower ; les palmarès et distinctions portent désormais la mention « saison terminée ».
 */
describe("(A04) une seule saison affichée, alignée sur le calendrier Tower", () => {
  it("le calendrier Tower ne connaît qu'une saison à la fois", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    const season = getTowerSchoolSeason(now);
    expect(season.name).toBe("S3 · 2026");
    expect(currentSeasonHeading(season.name)).toBe("Saison en cours : S3 · 2026");
  });

  it("une saison terminée ne peut pas être confondue avec la saison en cours", () => {
    expect(pastSeasonHeading("Été · 2026")).toBe("Palmarès · Été · 2026 · saison terminée");
    expect(pastSeasonHeading("Été · 2026")).not.toBe(currentSeasonHeading("S3 · 2026"));
  });

  it("l'accueil (et sa v2) et /tower lisent la même source : la saison Tower", () => {
    for (const path of ["src/app/page.tsx", "src/app/accueil-v2/page.tsx"]) {
      const page = readFileSync(path, "utf8");
      expect(page, path).toContain("currentSeasonHeading(");
      expect(page, path).not.toMatch(/🏆 Saison \{/);
    }
    expect(readFileSync("src/app/tower/page.tsx", "utf8")).toContain("getTowerSchoolSeason(");
    expect(readFileSync("src/lib/seasons.ts", "utf8")).toContain("return getTowerSeasonProgress();");
  });

  it("le palmarès et les distinctions sont marqués comme saison terminée", () => {
    expect(readFileSync("src/app/tower/palmares/page.tsx", "utf8")).toContain("pastSeasonHeading(");
    const honours = readFileSync("src/components/TowerSeasonHonours.tsx", "utf8");
    expect(honours).toContain("Palmarès : {award.title}");
    expect(honours).toContain("Palmarès : {badge.label}");
  });
});
