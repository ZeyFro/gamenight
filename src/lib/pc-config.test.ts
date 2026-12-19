import { describe, expect, it } from "vitest";
import { hasPcConfig, pcConfigSchema } from "./pc-config";

describe("config PC — schéma", () => {
  it("accepte les 4 champs facultatifs et transforme le vide en null", () => {
    expect(pcConfigSchema.parse({ cpu: "Intel i7", gpu: "RTX 4070", ram: "32 Go", peripherals: "Écran 27''" }))
      .toEqual({ cpu: "Intel i7", gpu: "RTX 4070", ram: "32 Go", peripherals: "Écran 27''" });
    expect(pcConfigSchema.parse({ cpu: "", gpu: "", ram: "", peripherals: "" }))
      .toEqual({ cpu: null, gpu: null, ram: null, peripherals: null });
    expect(pcConfigSchema.parse({ cpu: "  ", gpu: null, ram: null, peripherals: null }))
      .toEqual({ cpu: null, gpu: null, ram: null, peripherals: null });
  });

  it("refuse un champ trop long", () => {
    expect(pcConfigSchema.safeParse({ cpu: "a".repeat(121), gpu: "", ram: "", peripherals: "" }).success).toBe(false);
    expect(pcConfigSchema.safeParse({ cpu: "", gpu: "", ram: "", peripherals: "a".repeat(501) }).success).toBe(false);
  });

  it("accepte les champs au maximum autorisé", () => {
    expect(pcConfigSchema.safeParse({ cpu: "a".repeat(120), gpu: "", ram: "", peripherals: "a".repeat(500) }).success).toBe(true);
  });
});

describe("config PC — affichage conditionnel", () => {
  it("absent si aucun champ, ou config nulle", () => {
    expect(hasPcConfig(null)).toBe(false);
    expect(hasPcConfig({ cpu: null, gpu: null, ram: null, peripherals: null })).toBe(false);
  });

  it("présent dès qu'un seul champ est renseigné", () => {
    expect(hasPcConfig({ cpu: "Intel i7", gpu: null, ram: null, peripherals: null })).toBe(true);
    expect(hasPcConfig({ cpu: null, gpu: null, ram: null, peripherals: "Écran" })).toBe(true);
  });
});
