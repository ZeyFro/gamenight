import { describe, expect, it } from "vitest";
import { parseSessionName, SESSION_NAME_MAX_LENGTH } from "./session-name";

describe("parseSessionName (B04)", () => {
  it("vide ou absent : pas de nom", () => {
    expect(parseSessionName("")).toBeNull();
    expect(parseSessionName("   ")).toBeNull();
    expect(parseSessionName(null)).toBeNull();
  });

  it("compacte les espaces et retire les caractères de contrôle", () => {
    expect(parseSessionName("  Soirée   Coop\n\t#2 ")).toBe("Soirée Coop #2");
  });

  it("refuse (undefined) un nom trop long, accepte la longueur maximale", () => {
    expect(parseSessionName("a".repeat(SESSION_NAME_MAX_LENGTH))).toHaveLength(SESSION_NAME_MAX_LENGTH);
    expect(parseSessionName("a".repeat(SESSION_NAME_MAX_LENGTH + 1))).toBeUndefined();
  });
});
