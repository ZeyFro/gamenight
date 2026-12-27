import { describe, expect, it } from "vitest";
import { isIdeaBoxEnabled } from "./config";
import { ideaStatusMessage, isIdeaStatus, parseIdea, parseStatusChange } from "./rules";

describe("boîte à idées : règles", () => {
  it.each([undefined, "", "TRUE", "1", " true"])("IDEA_BOX_ENABLED=%j : éteint", (value) => {
    expect(isIdeaBoxEnabled({ IDEA_BOX_ENABLED: value })).toBe(false);
    expect(isIdeaBoxEnabled({ IDEA_BOX_ENABLED: "true" })).toBe(true);
  });

  it("titre de 80 caractères, texte de 500, tous deux obligatoires", () => {
    expect(parseIdea("t".repeat(80), "b".repeat(500))).not.toBeNull();
    expect(parseIdea("t".repeat(81), "b")).toBeNull();
    expect(parseIdea("t", "b".repeat(501))).toBeNull();
    for (const [title, body] of [["", "b"], ["t", " \n "], [null, "b"], ["t", 3]]) expect(parseIdea(title, body)).toBeNull();
    expect(parseIdea("  Un \n titre ", " a  \r\n\n\n\nb ")).toEqual({ title: "Un titre", body: "a\n\nb" });
  });

  it("un refus exige un mot d'explication, les autres états n'en gardent pas", () => {
    expect(parseStatusChange("REFUSED", " Trop cher ")).toEqual({ status: "REFUSED", refusalReason: "Trop cher" });
    for (const reason of [undefined, "", "  ", "x".repeat(301)]) expect(parseStatusChange("REFUSED", reason)).toBeNull();
    expect(parseStatusChange("DONE", "ignoré")).toEqual({ status: "DONE", refusalReason: null });
    for (const status of ["done", "toString", null]) expect(isIdeaStatus(status)).toBe(false);
  });

  it("message à l'auteur", () => {
    expect(ideaStatusMessage("Tournoi", "REVIEWING", null)).toBe("« Tournoi » est maintenant : à l'étude.");
    expect(ideaStatusMessage("Tournoi", "REFUSED", "Trop cher")).toBe("« Tournoi » est maintenant : refusée. Explication : Trop cher");
  });
});

describe("caractère nul", () => {
  it("est retiré des textes et de l'explication : PostgreSQL le refuserait (erreur 500)", () => {
    expect(parseIdea("a\u0000b", "c\u0000")).toEqual({ title: "ab", body: "c" });
    expect(parseIdea("\u0000", "c")).toBeNull();
    expect(parseStatusChange("REFUSED", "non\u0000")).toEqual({ status: "REFUSED", refusalReason: "non" });
  });
});
