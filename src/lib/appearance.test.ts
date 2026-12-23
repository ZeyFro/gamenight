import { describe, expect, it } from "vitest";
import { APPEARANCE_COLORS, DEFAULT_APPEARANCE, SEASONAL_COLORS, appearanceVariables, contrastRatio, isNewDesignEnabled, isV6Enabled, parseAppearance, serializeAppearance } from "./appearance";

describe("interrupteur NEW_DESIGN_ENABLED", () => {
  it("n'est allumé que par la valeur exacte « true »", () => {
    expect(isNewDesignEnabled({ NEW_DESIGN_ENABLED: "true" })).toBe(true);
    for (const value of [undefined, "", "1", "TRUE", "false"]) expect(isNewDesignEnabled({ NEW_DESIGN_ENABLED: value })).toBe(false);
  });
});

it("V6_ENABLED exige la valeur exacte « true » et le nouveau design", () => {
  expect(isV6Enabled({ V6_ENABLED: "true", NEW_DESIGN_ENABLED: "true" })).toBe(true);
  expect(isV6Enabled({ V6_ENABLED: "true" })).toBe(false);
  for (const value of [undefined, "", "1", "TRUE", "false"]) expect(isV6Enabled({ V6_ENABLED: value, NEW_DESIGN_ENABLED: "true" })).toBe(false);
});

describe("cookie d'apparence", () => {
  it("fait l'aller-retour", () => {
    const value = { mode: "light", color: "#49ddb6" } as const;
    expect(parseAppearance(serializeAppearance(value))).toEqual(value);
  });
  it("ignore toute valeur inattendue", () => {
    for (const value of [undefined, null, "", "dark", "blue.8b5cf6", "dark.8b5cf", "dark.8b5cf6;color:red", "dark.url(x)", "dark.8B5CF6 "]) {
      expect(parseAppearance(value), String(value)).toEqual(DEFAULT_APPEARANCE);
    }
  });
});

describe("couleurs dérivées", () => {
  const colors = [...APPEARANCE_COLORS.map(({ value }) => value), ...Object.values(SEASONAL_COLORS), "#000000", "#ffffff", "#ffff00", "#0000ff", "#808080", "#ff0000"];
  const backdrops = { dark: ["#0a0a13", "#181827", "#242438"], light: ["#ffffff", "#f3f4fc", "#eceaf7"] } as const;
  it.each(colors)("%s : texte d'accent et boutons lisibles (4,5:1) dans les deux modes", (color) => {
    for (const mode of ["dark", "light"] as const) {
      const vars = appearanceVariables({ mode, color });
      for (const backdrop of backdrops[mode]) expect(contrastRatio(vars["--accent"], backdrop), `${mode} ${backdrop}`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(vars["--accent-foreground"], vars["--accent"])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(vars["--gn-on-brand"], vars["--gn-brand"])).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("garde la couleur exacte du joueur pour les boutons et l'image", () => {
    expect(appearanceVariables({ mode: "dark", color: "#49ddb6" })["--gn-brand"]).toBe("#49ddb6");
  });
});
