import { readFileSync } from "node:fs";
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
    expect(guideSections([], {}).map((section) => section.title)).not.toContain("Demander à l’assistant");
  });

  it("allumées : rangées par ce qu'on veut faire, une seule rubrique par titre", () => {
    const guide = guideSections([], TOUT).map((section) => section.title);
    expect(guide).toEqual(["Organiser une soirée", "Demander à l’assistant", "Gagner des cartes", "Gagner de l’XP et des badges", "Dépenser mon XP",
      "Jouer entre deux soirées", "Soigner mon profil", "Proposer une idée", "Parler comme les joueurs"]);
    expect(guideSections([], TOUT).find((section) => section.title === "Soigner mon profil")!.lines).toHaveLength(3);
  });

  it("les écrans V6 ne sont pas annoncés tant que la V6 est éteinte", () => {
    const texte = featureSections({ ...TOUT, V6_ENABLED: "" }).flatMap((section) => section.lines).join(" ");
    expect(texte).not.toMatch(/boosters|pass de saison|factions|idée|ton année|salle des trophées/);
    expect(titres({ ...TOUT, V6_ENABLED: "" })).not.toContain("Gagner des cartes");
  });

  it("une ligne liée à un second interrupteur disparaît avec lui", () => {
    const cartes = featureSections({ ...TOUT, CARD_TRADES_ENABLED: "" }).find((section) => section.title === "Gagner des cartes")!;
    expect(cartes.lines.join(" ")).not.toContain("Échange");
  });
});

describe("guide : phrases justes (#1161)", () => {
  const lignes = (env: Record<string, string>, title: string) => featureSections(env).find((section) => section.title === title)!.lines.join(" ");

  it("la confirmation obligatoire vaut pour le site seulement (Discord sait créer directement)", () => {
    expect(lignes(TOUT, "Demander à l’assistant")).toContain("Sur le site, rien n’est créé");
  });

  it("le duel n'est montré qu'avec les cartes allumées", () => {
    expect(lignes(TOUT, "Jouer entre deux soirées")).toContain("duel");
    expect(lignes({ ...TOUT, TCG_ENABLED: "" }, "Jouer entre deux soirées")).not.toContain("duel");
  });
});

describe("page /guide : courte, sans annonce de remise à zéro en tête", () => {
  const page = readFileSync("src/app/guide/page.tsx", "utf8");
  it("ne parle plus de ce qui repart de zéro, et les rubriques passent avant l'aide", () => {
    expect(page).not.toContain("repart de zéro");
    expect(page.indexOf("guideSections(SECTIONS)")).toBeLessThan(page.indexOf('id="pseudo-injurieux"'));
  });
});
