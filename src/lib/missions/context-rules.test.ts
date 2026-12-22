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

  it("une rareté sans barème (Mythique, Sommet) n'est pas recyclable : pas de mission de recyclage impossible", () => {
    const onlyMythic = deriveTcgFacts([{ rarity: NO_SCALE, quantity: 5, metadata: {} }], {}, []);
    expect(onlyMythic.recyclableCopies).toBe(0);
    // Reste échangeable (décision de la PR B : Mythique et Sommet s'échangent).
    expect(onlyMythic.hasTradableSpare).toBe(true);
    const mixed = deriveTcgFacts([{ rarity: NO_SCALE, quantity: 5, metadata: {} }, { rarity: "COMMON", quantity: 3, metadata: {} }], {}, []);
    expect(mixed.recyclableCopies).toBe(2);
  });

  it("une rareté sans coût de fabrication n'est jamais fabricable, même avec beaucoup de fragments", () => {
    expect(deriveTcgFacts([], { [NO_SCALE]: 999_999 }, [{ rarity: NO_SCALE, metadata: {} }]).canCraft).toBe(false);
  });
});
