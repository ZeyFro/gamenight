import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MASKED_PLAYER_NAME,
  blockedWords,
  isOffensiveName,
  normalizePublicName,
  publicPlayerName,
} from "@/lib/public-name";

/**
 * Audit visuel du 23/11/2026 (A18) : un pseudo injurieux s'affichait tel quel dans le classement. Il est remplacé à
 * l'affichage par « Joueur masqué », la liste des mots reste configurable, et un lien mène au signalement staff.
 */
describe("(A18) pseudos injurieux masqués", () => {
  const words = blockedWords({});

  it("ignore la casse, les accents et les séparateurs", () => {
    expect(normalizePublicName("  EnCuLé_42 ")).toBe("encule 42");
    expect(isOffensiveName("ENCULÉ", words)).toBe(true);
    expect(isOffensiveName("  Salope_42 ", words)).toBe(true);
  });

  it("attrape un mot collé à des chiffres sans masquer un prénom proche", () => {
    expect(isOffensiveName("connard69", words)).toBe(true);
    expect(isOffensiveName("Connor", words)).toBe(false);
    expect(isOffensiveName("Pseudo tranquille", words)).toBe(false);
  });

  it("masque « PAPED LeKurwaFaché » et garde le lien de signalement (A18)", () => {
    expect(isOffensiveName("PAPED LeKurwaFaché", words)).toBe(true);
    expect(publicPlayerName("PAPED LeKurwaFaché", words)).toBe(MASKED_PLAYER_NAME);
    for (const variant of ["Kurwa", "KURWY_42", "kurwo", "Kurva", "LeKurwaFache"]) {
      expect(publicPlayerName(variant, words), variant).toBe(MASKED_PLAYER_NAME);
    }
    expect(publicPlayerName("Kurt", words)).toBe("Kurt");
    expect(readFileSync("src/app/classement/page.tsx", "utf8")).toContain("Signaler ce pseudo au staff");
  });

  it("rend « Joueur masqué » à la place du pseudo", () => {
    expect(publicPlayerName("Salope", words)).toBe(MASKED_PLAYER_NAME);
    expect(publicPlayerName("Melah<3", words)).toBe("Melah<3");
  });

  it("la liste est configurable par PUBLIC_NAME_BLOCKED_WORDS, en plus des mots par défaut", () => {
    const custom = blockedWords({ PUBLIC_NAME_BLOCKED_WORDS: "Kikoolol, zboub" });
    expect(isOffensiveName("kikoolol", custom)).toBe(true);
    expect(isOffensiveName("ZBOUB", custom)).toBe(true);
    expect(isOffensiveName("connard", custom)).toBe(true);
    expect(isOffensiveName("kikoolol", blockedWords({}))).toBe(false);
  });

  it("le classement, Potes et le guide utilisent le masquage et le signalement", () => {
    expect(readFileSync("src/lib/scoreboard.ts", "utf8")).toContain("publicPlayerName(");
    expect(readFileSync("src/app/potes/page.tsx", "utf8")).toContain("publicPlayerName(");
    const classement = readFileSync("src/app/classement/page.tsx", "utf8");
    expect(classement).toContain("entry.masked");
    expect(classement).toContain("/guide#pseudo-injurieux");
    expect(readFileSync("src/app/guide/page.tsx", "utf8")).toContain('id="pseudo-injurieux"');
  });

  it("le classement Tower, son palmarès et le récapitulatif hebdomadaire masquent aussi (A18)", () => {
    expect(readFileSync("src/app/tower/page.tsx", "utf8")).toContain("publicPlayerName(");
    expect(readFileSync("src/lib/tower-season-podium.ts", "utf8")).toContain("publicPlayerName(");
    expect(readFileSync("src/lib/tower-weekly-recap.ts", "utf8")).toContain("publicPlayerName(");
  });
});
