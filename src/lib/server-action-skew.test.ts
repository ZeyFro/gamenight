import { describe, expect, it } from "vitest";
import { isServerActionSkewError } from "./server-action-skew";

describe("isServerActionSkewError", () => {
  it("reconnaît le message observé en Production (bug S10)", () => {
    const error = new Error(
      'Failed to find Server Action "7f9c2e1a0b3d4f5". This request might be from an older or newer deployment.',
    );
    expect(isServerActionSkewError(error)).toBe(true);
  });

  it("reconnaît la variante de message « was not found on the server »", () => {
    expect(isServerActionSkewError(new Error('Server Action "abc" was not found on the server.'))).toBe(true);
  });

  it("reconnaît une chaîne brute, insensible à la casse", () => {
    expect(isServerActionSkewError("failed to find server action \"abc\"")).toBe(true);
  });

  it("ignore toute autre erreur", () => {
    expect(isServerActionSkewError(new Error("base indisponible"))).toBe(false);
    expect(isServerActionSkewError(new Error("erreur=confirmation"))).toBe(false);
    expect(isServerActionSkewError(null)).toBe(false);
    expect(isServerActionSkewError(undefined)).toBe(false);
    expect(isServerActionSkewError({ digest: "NEXT_REDIRECT" })).toBe(false);
  });
});
