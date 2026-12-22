import { describe, expect, it } from "vitest";
import { readCardFace, toCardView } from "./card-view";

const EMPTY = { image: null, imageAlt: null, quote: null, number: null, game: null, exclusive: false };

describe("lecteur de Card.metadata", () => {
  it("lit le format écrit par l'import", async () => {
    const { toRow } = await import("../../../scripts/import-cards-lib.mjs");
    const source = { code: "zz-001", name: "Carte", rarity: "RARE", set: "exemple", number: 7, quote: "Citation", game: "Jeu", image: "/cartes/exemple/zz-001.webp", imageAlt: "Dessin", exclusive: true };
    expect(readCardFace(toRow(source).metadata)).toEqual({ image: source.image, imageAlt: "Dessin", quote: "Citation", number: 7, game: "Jeu", exclusive: true });
    expect(readCardFace(toRow({ ...source, quote: "", exclusive: false }).metadata)).toMatchObject({ quote: null, exclusive: false });
  });

  it.each([null, undefined, "texte", 3, [], {}, { image: 3, imageAlt: {}, quote: " ", number: "7", game: null, exclusive: "true" }, { number: -1 }, { number: 1.5 }])(
    "tolère %j", (metadata) => expect(readCardFace(metadata)).toEqual(EMPTY),
  );

  it.each(["https://exemple.test/a.webp", "//exemple.test/a.webp", "/cartes/../secret.webp", "/cartes/jeu/a.png", "javascript:alert(1)"])(
    "refuse l'image %s", (image) => expect(readCardFace({ image }).image).toBeNull(),
  );

  it("texte alternatif : le nom à défaut ; aucune clé libre du JSON ne sort", () => {
    const view = toCardView({ id: "c1", code: "a", name: "Nom", rarity: "COMMON", setCode: "jeu", metadata: { note: "interne" } });
    expect(view).toEqual({ cardId: "c1", code: "a", name: "Nom", rarity: "COMMON", setCode: "jeu", ...EMPTY, imageAlt: "Nom" });
  });
});
