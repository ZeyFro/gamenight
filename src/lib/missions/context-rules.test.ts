import { describe, expect, it } from "vitest";
import { deriveTcgFacts } from "./context-rules";

const EXCLUSIVE = { exclusive: true };

describe("missions : faits TCG pour l'éligibilité", () => {
  it("compte les exemplaires en trop (la dernière copie est gardée)", () => {
    const facts = deriveTcgFacts([{ quantity: 3, metadata: {} }, { quantity: 1, metadata: {} }, { quantity: 2, metadata: {} }], {}, []);
    expect(facts.recyclableCopies).toBe(3);
    expect(facts.hasTradableSpare).toBe(true);
  });

  it("une carte exclusive en trop est recyclable mais pas échangeable", () => {
    const facts = deriveTcgFacts([{ quantity: 4, metadata: EXCLUSIVE }], {}, []);
    expect(facts.recyclableCopies).toBe(3);
    expect(facts.hasTradableSpare).toBe(false);
  });

  it("aucun doublon : rien de recyclable ni d'échangeable", () => {
    expect(deriveTcgFacts([{ quantity: 1, metadata: {} }], {}, [])).toEqual({ recyclableCopies: 0, canCraft: false, hasTradableSpare: false });
  });

  it("fabrication : coût 10/50/200/1000 selon la rareté, carte active non exclusive seulement", () => {
    const catalog = [{ rarity: "COMMON" as const, metadata: {} }, { rarity: "RARE" as const, metadata: {} }];
    expect(deriveTcgFacts([], { COMMON: 9 }, catalog).canCraft).toBe(false);
    expect(deriveTcgFacts([], { COMMON: 10 }, catalog).canCraft).toBe(true);
    expect(deriveTcgFacts([], { RARE: 49 }, catalog).canCraft).toBe(false);
    expect(deriveTcgFacts([], { RARE: 50 }, catalog).canCraft).toBe(true);
    // Fragments d'une rareté sans carte fabricable : rien à fabriquer.
    expect(deriveTcgFacts([], { LEGENDARY: 5000 }, catalog).canCraft).toBe(false);
    expect(deriveTcgFacts([], { COMMON: 500 }, [{ rarity: "COMMON", metadata: EXCLUSIVE }]).canCraft).toBe(false);
  });
});
