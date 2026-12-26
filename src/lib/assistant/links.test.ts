import { describe, expect, it } from "vitest";
import { assistantHref, readAssistantPrefill } from "./links";

const read = (href: string) => readAssistantPrefill(Object.fromEntries(new URL(href, "https://example.test").searchParams));

describe("lien prérempli de l'assistant", () => {
  it("fait l'aller-retour sans perte", () => {
    const draft = { gameId: "jeu_1", date: "2026-11-27", time: "21:30", guestIds: ["a1", "b2"], communityId: "serveur-1" };
    expect(read(assistantHref(draft))).toEqual(draft);
  });
  it("sans brouillon, ne préremplit rien", () => expect(readAssistantPrefill({ jeu: "a" })).toBeNull());
  it("ignore toute valeur mal formée", () => {
    expect(readAssistantPrefill({ soiree: "1", jeu: "<script>", date: "2026-02-31x", heure: "25:00", avec: "ok1,<img>,a b", serveur: ["a", "b"] }))
      .toEqual({ gameId: null, date: null, time: null, guestIds: ["ok1"], communityId: null });
  });
  it("borne le nombre d'invités", () => {
    const guestIds = Array.from({ length: 80 }, (_, i) => `u${i}`);
    expect(read(assistantHref({ guestIds }))?.guestIds).toHaveLength(25);
    expect(readAssistantPrefill({ soiree: "1", avec: guestIds.join(",") })?.guestIds).toHaveLength(25);
  });
});
