import { describe, expect, it } from "vitest";
import { featureSections, guideSections } from "./guide-sections";

const TOUT = Object.fromEntries([
  "V6_ENABLED", "NEW_DESIGN_ENABLED", "ASSISTANT_ENABLED", "TCG_ENABLED", "CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED", "CARD_EXTRAS_ENABLED",
  "MISSIONS_ENABLED", "SEASON_PASS_ENABLED", "SHOP_ROTATION_ENABLED", "GRADE_SHELVES_ENABLED", "MINI_GAMES_ENABLED", "FACTION_WAR_ENABLED",
  "IDEA_BOX_ENABLED", "YEAR_RECAP_ENABLED", "PROFILE_HIGHLIGHTS_ENABLED", "FRIEND_CARD_ENABLED", "VOICE_PARTY_ENABLED", "VOICE_PRESENCE_ENABLED",
].map((name) => [name, "true"]));
const titres = (env: Record<string, string>) => featureSections(env).map((section) => section.title);

describe("guide : nouvelles fonctions", () => {
  it("éteintes : rien n'est ajouté", () => {
    expect(featureSections({})).toEqual([]);
    expect(guideSections([], {}).map((section) => section.title)).not.toContain("Assistant");
  });

  it("allumées : une rubrique chacune, dans le guide", () => {
    expect(titres(TOUT)).toEqual(["Assistant", "Cartes", "Missions", "Pass de saison", "Boutique de la semaine", "Mini-jeux", "Guerre des factions",
      "Boîte à idées", "Bilan de l’année", "Trophées et statut", "Carte d’amitié", "Parties en vocal"]);
    expect(guideSections([], TOUT).map((section) => section.title)).toEqual(expect.arrayContaining(titres(TOUT)));
  });

  it("les écrans V6 ne sont pas annoncés tant que la V6 est éteinte", () => {
    expect(titres({ ...TOUT, V6_ENABLED: "" })).toEqual(["Assistant", "Missions", "Boutique de la semaine", "Mini-jeux", "Carte d’amitié", "Parties en vocal"]);
  });

  it("une ligne liée à un second interrupteur disparaît avec lui", () => {
    const cartes = featureSections({ ...TOUT, CARD_TRADES_ENABLED: "" }).find((section) => section.title === "Cartes")!;
    expect(cartes.lines.join(" ")).not.toContain("Échange");
  });
});

describe("guide : phrases justes (#1161)", () => {
  const lignes = (env: Record<string, string>, title: string) => featureSections(env).find((section) => section.title === title)!.lines.join(" ");

  it("la confirmation obligatoire vaut pour le site seulement (Discord sait créer directement)", () => {
    expect(lignes(TOUT, "Assistant")).toContain("Sur le site, rien n’est créé");
  });

  it("le duel n'est montré qu'avec les cartes allumées", () => {
    expect(lignes(TOUT, "Mini-jeux")).toContain("duel");
    expect(lignes({ ...TOUT, TCG_ENABLED: "" }, "Mini-jeux")).not.toContain("duel");
  });
});
