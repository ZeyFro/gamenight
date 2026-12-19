import { describe, expect, it } from "vitest";
import { towerProofExpectation, towerProveSentence } from "./tower-proof-expectation";

describe("preuve attendue d'un défi solo", () => {
  it("donne le code de preuve, source commune du site et de /tower defi", () => {
    const text = towerProofExpectation({ allowsPastProof: false, proofCode: "TWR-ABC123" });
    expect(text).toContain("Code de preuve : TWR-ABC123.");
    expect(towerProveSentence({ allowsPastProof: false, proofCode: "TWR-ABC123" })).toBe(`Prouve : ${text}`);
  });
  it("annonce la preuve antérieure acceptée sans code", () => {
    expect(towerProveSentence({ allowsPastProof: true, proofCode: null }).startsWith("Prouve : ")).toBe(true);
  });
  it("défi mesuré Steam : rien à déposer", () => {
    expect(towerProveSentence({ allowsPastProof: false, proofCode: null, measureKind: "STEAM_PLAYTIME" })).toContain("mesuré automatiquement sur Steam");
  });
  it("jamais de phrase vide", () => {
    expect(towerProveSentence({ allowsPastProof: false, proofCode: null }).startsWith("Prouve : ")).toBe(true);
  });
});
