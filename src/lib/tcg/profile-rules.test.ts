import { describe, expect, it } from "vitest";
import { SHOWCASE_CARDS_MAX, resolveAvatar, resolveShowcase, validateShowcaseCards } from "./profile-rules";

describe("validateShowcaseCards", () => {
  it("accepte 0 à 3 identifiants distincts", () => {
    expect(SHOWCASE_CARDS_MAX).toBe(3);
    expect(validateShowcaseCards([])).toBe("ok");
    expect(validateShowcaseCards(["a", "b", "c"])).toBe("ok");
  });
  it("refuse plus de 3 cartes, les doublons et les identifiants invalides", () => {
    expect(validateShowcaseCards(["a", "b", "c", "d"])).toBe("too_many");
    expect(validateShowcaseCards(["a", "a"])).toBe("duplicate");
    expect(validateShowcaseCards(["a", ""])).toBe("invalid");
    expect(validateShowcaseCards(["a", 3 as unknown as string])).toBe("invalid");
  });
});

describe("resolveShowcase / resolveAvatar", () => {
  const valid = new Set(["a", "c"]);
  it("ignore les cartes invalides, garde l'ordre et retire les doublons", () => {
    expect(resolveShowcase(["c", "b", "a", "c"], valid)).toEqual(["c", "a"]);
    expect(resolveShowcase(null, valid)).toEqual([]);
    expect(resolveShowcase(["a", "b", "c", "d"], new Set(["a", "b", "c", "d"]))).toEqual(["a", "b", "c"]);
  });
  it("avatar : carte valide sinon null (repli Discord)", () => {
    expect(resolveAvatar("a", valid)).toBe("a");
    expect(resolveAvatar("b", valid)).toBeNull();
    expect(resolveAvatar(null, valid)).toBeNull();
  });
});
