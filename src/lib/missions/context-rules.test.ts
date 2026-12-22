import { describe, expect, it } from "vitest";
import { deriveTcgFacts } from "./context-rules";

const EXCLUSIVE = { exclusive: true };
// Mythique et Sommet (PR B) n'ont aucun barème de recyclage ni de fabrication. Tant que l'enum Prisma ne les connaît pas
// (avant la fusion de B), on les passe par un cast : le code ne lit que `rarity` comme clé de table.
const NO_SCALE = "MYTHIC" as unknown as "COMMON";

describe("missions : faits TCG pour l'éligibilité", () => {
  it("compte les exemplaires en trop (la dernière copie est gardée)", () => {
    const facts = deriveTcgFacts([{ rarity: "COMMON", quantity: 3, metadata: {} }, { rarity: "COMMON", quantity: 1, metadata: {} }, { rarity: "COMMON", quantity: 2, metadata: {} }], {}, []);
    expect(facts.recyclableCopies).toBe(3);
    expect(facts.hasTradableSpare).toBe(true);
  });

  it("une carte exclusive en trop est recyclable mais pas échangeable", () => {
    const facts = deriveTcgFacts([{ rarity: "COMMON", quantity: 4, metadata: EXCLUSIVE }], {}, []);
    expect(facts.recyclableCopies).toBe(3);
    expect(facts.hasTradableSpare).toBe(false);
  });

  it("aucun doublon : rien de recyclable ni d'échangeable", () => {
    expect(deriveTcgFacts([{ rarity: "COMMON", quantity: 1, metadata: {} }], {}, [])).toEqual({ recyclableCopies: 0, canCraft: false, hasTradableSpare: false });
  });

  it("fabrication : il faut le coût (10/50/200/1000) dans une rareté où une carte non exclusive manque", () => {
    const missing = [{ rarity: "COMMON" as const, missingRegular: 1 }, { rarity: "RARE" as const, missingRegular: 4 }];
    expect(deriveTcgFacts([], { COMMON: 9 }, missing).canCraft).toBe(false);
    expect(deriveTcgFacts([], { COMMON: 10 }, missing).canCraft).toBe(true);
    expect(deriveTcgFacts([], { RARE: 49 }, missing).canCraft).toBe(false);
    expect(deriveTcgFacts([], { RARE: 50 }, missing).canCraft).toBe(true);
    // Les fragments sont dans une rareté où rien ne manque : rien à fabriquer.
    expect(deriveTcgFacts([], { LEGENDARY: 5000 }, missing).canCraft).toBe(false);
    expect(deriveTcgFacts([], { COMMON: 500 }, [{ rarity: "COMMON", missingRegular: 0 }]).canCraft).toBe(false);
    // Un seul jeu suffit.
    expect(deriveTcgFacts([], { COMMON: 10 }, [{ rarity: "COMMON", missingRegular: 0 }, { rarity: "COMMON", missingRegular: 1 }]).canCraft).toBe(true);
  });

  it("une rareté sans barème (Mythique, Sommet) n'est pas recyclable : pas de mission de recyclage impossible", () => {
    const onlyMythic = deriveTcgFacts([{ rarity: NO_SCALE, quantity: 5, metadata: {} }], {}, []);
    expect(onlyMythic.recyclableCopies).toBe(0);
    // Reste échangeable (décision de la PR B : Mythique et Sommet s'échangent).
    expect(onlyMythic.hasTradableSpare).toBe(true);
    const mixed = deriveTcgFacts([{ rarity: NO_SCALE, quantity: 5, metadata: {} }, { rarity: "COMMON", quantity: 3, metadata: {} }], {}, []);
    expect(mixed.recyclableCopies).toBe(2);
  });

  it("une rareté sans coût de fabrication n'est jamais fabricable, même avec beaucoup de fragments", () => {
    expect(deriveTcgFacts([], { [NO_SCALE]: 999_999 }, [{ rarity: NO_SCALE, missingRegular: 5 }]).canCraft).toBe(false);
  });
});
