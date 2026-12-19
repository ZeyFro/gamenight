import { describe, expect, it } from "vitest";
import { towerWelcomePanel, welcomeActionUrl } from "@/lib/tower-onboarding-panel";

describe("panneau d’accueil The Tower sur Discord", () => {
  it("préserve les identifiants Discord et rejette une action non déclarée", () => {
    expect(towerWelcomePanel().components[0].components.map((action) => action.custom_id)).toEqual([
      "gn:welcome:players",
      "gn:welcome:evening",
      "gn:welcome:tower",
    ]);
    expect(welcomeActionUrl("constructor")).toBeNull();
  });
});
