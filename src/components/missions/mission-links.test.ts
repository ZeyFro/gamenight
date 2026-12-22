import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MISSION_TYPES } from "@/lib/missions/catalog";
import { missionLink } from "./mission-links";

describe("liens des missions", () => {
  it("ne pointent que vers des pages existantes (/cartes est livrée par la PR « cartes et boosters »)", () => {
    const hrefs = new Set(MISSION_TYPES.flatMap(({ id }) => missionLink(id, true)?.href ?? []));
    expect(hrefs.size).toBeGreaterThan(0);
    for (const href of hrefs) if (href !== "/cartes") expect(existsSync(`src/app${href}/page.tsx`), href).toBe(true);
  });

  it("cartes fermées : aucun lien vers les boosters ; type inconnu : aucun lien", () => {
    expect(missionLink("BOOSTER_OPENED", true)?.href).toBe("/cartes");
    expect(missionLink("BOOSTER_OPENED", false)).toBeNull();
    expect(missionLink("SESSION_VALIDATED", false)?.href).toBe("/sessions");
    expect(missionLink("toString", true)).toBeNull();
  });
});
