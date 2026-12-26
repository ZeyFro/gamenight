import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sectionTabsFor } from "@/components/nav-links";

describe("/sessions : Roulette et Tournois passent par les onglets seuls", () => {
  it("les onglets les proposent, quels que soient les interrupteurs", () => {
    const tabs = sectionTabsFor("/sessions", { notifications: false, tower: false })!.tabs.map(({ href }) => href);
    expect(tabs).toEqual(expect.arrayContaining(["/roulette", "/tournois"]));
  });
  it("la page ne les répète plus en boutons", () => {
    const page = readFileSync("src/app/sessions/page.tsx", "utf8");
    expect(page).not.toMatch(/href="\/(roulette|tournois)"/);
  });
});
