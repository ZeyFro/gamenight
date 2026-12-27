import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECTION_TABS, featureLinks, plusLinks, sectionTabsFor, visibleNavLinks } from "@/components/nav-links";
import { v6Current, v6More, v6Nav, v6PlusActive, type V6Features } from "./v6-nav";

const ALL: V6Features = { tower: true, cards: true, missions: true, pass: true, notifications: true, recap: true, factions: true, miniGames: true, ideas: true, boosters: true };
const NONE: V6Features = { tower: false, cards: false, missions: false, pass: false, notifications: false, recap: false, factions: false, miniGames: false, ideas: false };
const KEYS = Object.keys(ALL) as (keyof V6Features)[];
const hrefs = (links: { href: string }[]) => links.map(({ href }) => href);
const entries = (features: V6Features) => [...v6Nav(features).play, ...v6Nav(features).mine];
const more = (features: V6Features) => v6More(features).flatMap(({ links }) => hrefs(links));

describe("navigation du cadre V6", () => {
  it("tout allumé : huit entrées en deux groupes, puis « Plus »", () => {
    const { play, mine, mobile, mobileMore } = v6Nav(ALL);
    expect(play.map(({ label }) => label)).toEqual(["Accueil", "Soirées", "Jeux", "The Tower"]);
    expect(mine.map(({ label }) => label)).toEqual(["Cartes", "Missions", "Boutique", "Profil"]);
    expect(mobile.map(({ label }) => label)).toEqual(["Accueil", "Soirées", "Cartes", "Profil"]);
    expect(mobileMore.map(({ label }) => label)).toEqual(["Jeux", "The Tower", "Missions", "Boutique"]);
    expect(more(ALL)).toEqual(expect.arrayContaining(["/mini-jeux", "/factions", "/pass", "/bilan", "/tournois", "/guide", "/apparence"]));
    expect(more(ALL)).not.toContain("/assistant");
  });

  it("tout éteint : aucune page fermée, nulle part", () => {
    const { play, mine, mobile } = v6Nav(NONE);
    expect(hrefs([...play, ...mine])).toEqual(["/", "/sessions", "/bibliotheque", "/profil/boutique", "/profil"]);
    expect(hrefs(mobile)).toEqual(["/", "/sessions", "/profil"]);
    for (const href of ["/classement", "/saisons", "/ascension", "/notifications", "/cartes", "/missions", "/pass", "/tower", "/bilan", "/factions", "/assistant", "/mini-jeux", "/idees"]) expect(more(NONE)).not.toContain(href);
    expect(v6More(NONE).every(({ links }) => links.length > 0)).toBe(true);
  });

  it("page principale éteinte, onglet allumé : l'onglet redevient une entrée", () => {
    const factions = { ...ALL, tower: false };
    expect(v6Nav(factions).play.map(({ label }) => label)).toEqual(["Accueil", "Soirées", "Jeux", "Factions"]);
    expect(v6Nav(factions).mobileMore.map(({ label }) => label)).toEqual(["Jeux", "Factions", "Missions", "Boutique"]);
    expect(more(factions)).not.toContain("/factions");
    expect(v6Current("/factions", factions)).toBe("/factions");
    expect(sectionTabsFor("/factions", factions)).toBeNull();

    const pass = { ...ALL, missions: false };
    expect(v6Nav(pass).mine.map(({ label }) => label)).toEqual(["Cartes", "Pass de saison", "Boutique", "Profil"]);
    expect(v6Nav(pass).mobileMore.map(({ label }) => label)).toContain("Pass de saison");
    expect(more(pass)).not.toContain("/pass");
    expect(v6Current("/pass", pass)).toBe("/pass");
    expect(sectionTabsFor("/pass", pass)).toBeNull();
  });

  it.each([
    ["/mini-jeux", "/bibliotheque"], ["/mini-jeux/quiz", "/bibliotheque"], ["/tierlist", "/bibliotheque"], ["/wishlist", "/bibliotheque"],
    ["/factions", "/tower"], ["/classement", "/tower"], ["/pass", "/missions"], ["/bilan", "/profil"], ["/bilan/2026", "/profil"],
    ["/potes", "/profil"], ["/calendrier", "/sessions"], ["/profil/boutique", "/profil/boutique"], ["/profil/parametres", "/profil"], ["/cartes/album/minecraft", "/cartes"], ["/", "/"],
  ])("sur %s, l'entrée %s reste allumée, et elle seule", (path, entry) => {
    expect(v6Current(path, ALL)).toBe(entry);
  });

  it("aucune entrée allumée hors des sections", () => {
    for (const path of ["/admin", "/assistant", "/guide"]) expect(v6Current(path, ALL), path).toBeUndefined();
  });

  it("les onglets : Factions, Pass et Bilan, seulement quand ils sont allumés", () => {
    const labels = (path: string, features: V6Features) => sectionTabsFor(path, features)?.tabs.map(({ label }) => label);
    expect(labels("/factions", ALL)).toEqual(["Défis", "Classement", "Saisons", "Ascension", "Factions"]);
    expect(labels("/pass", ALL)).toEqual(["Missions", "Pass de saison"]);
    expect(labels("/bilan/2026", ALL)).toEqual(["Profil", "Potes", "Familles", "Notifications", "Bilan"]);
    expect(labels("/tower", { ...ALL, factions: false })).not.toContain("Factions");
    expect(labels("/missions", { ...ALL, pass: false })).toBeUndefined();
    expect(labels("/profil", { ...ALL, recap: false })).not.toContain("Bilan");
  });

  const COMBOS = Array.from({ length: 2 ** KEYS.length }, (_, n) => Object.fromEntries(KEYS.map((key, i) => [key, Boolean(n & (1 << i))])) as unknown as V6Features);
  it("les 1 024 combinaisons : chaque page allumée est atteignable, aucune page éteinte, aucun doublon", () => {
    for (const features of COMBOS) {
      const { play, mine, mobile, mobileMore } = v6Nav(features);
      const today = new Set([
        ...hrefs([...visibleNavLinks(features.tower)]), ...hrefs([...plusLinks(features.boosters)]), ...hrefs(featureLinks({ cards: features.cards, missions: features.missions, newDesign: true })),
        // Pages qui n'existent qu'en V6 : aucun lien dans l'ancien menu.
        ...(features.pass ? ["/pass"] : []), ...(features.recap ? ["/bilan"] : []), ...(features.factions ? ["/factions"] : []), ...(features.miniGames ? ["/mini-jeux"] : []), ...(features.ideas ? ["/idees"] : []),
        ...SECTION_TABS.filter(({ id }) => id !== "tower" || features.tower).flatMap(({ tabs }) => hrefs(tabs.filter((tab) => !tab.requires || features[tab.requires]))),
      ]);
      for (const reachable of [[...hrefs([...play, ...mine]), ...more(features)], [...hrefs([...mobile, ...mobileMore]), ...more(features)]]) {
        expect(reachable.toSorted(), JSON.stringify(features)).toEqual([...today].toSorted());
      }
      // Une entrée principale par page, et un onglet ne fait pas doublon avec sa page allumée.
      expect(entries(features).some(({ href }) => href === "/factions")).toBe(features.factions && !features.tower);
      expect(entries(features).some(({ href }) => href === "/pass")).toBe(features.pass && !features.missions);
    }
  });

  it("« Plus » du téléphone s'allume sur ses propres pages seulement", () => {
    for (const path of ["/bibliotheque", "/mini-jeux/quiz", "/tower", "/factions", "/classement", "/missions", "/pass", "/profil/boutique", "/guide", "/soutiens", "/idees", "/apparence"]) expect(v6PlusActive(path, ALL), path).toBe(true);
    for (const path of ["/", "/sessions", "/calendrier", "/cartes/album", "/profil", "/bilan", "/potes", "/admin", "/assistant"]) expect(v6PlusActive(path, ALL), path).toBe(false);
  });
});

it.each(["v6.css", "v6-cadre.css", "v6-pass.css", "v6-idees.css"])("%s ne vise que des classes v6 : sans composant V6, aucune page ne change", (file) => {
  const css = readFileSync(`src/components/v6/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].map(([, selector]) => selector.trim()).filter((selector) => !selector.startsWith("@"));
  expect(selectors.length).toBeGreaterThan(20);
  // Une virgule hors parenthèses sépare deux sélecteurs : chacun doit nommer une classe v6. Seul le premier bloc de v6.css s'en passe : il ne pose que des variables --v6-*.
  const loose = selectors.flatMap((selector) => selector.split(/,(?![^()]*\))/)).filter((selector) => !/\.v6-|\[class\*="v6-/.test(selector));
  expect(loose).toEqual(file === "v6.css" ? ["html.gn-v5"] : []);
  const variables = /html\.gn-v5 \{([^}]*)\}/.exec(css)?.[1] ?? "";
  expect([...variables.matchAll(/(--[\w-]+):/g)].every(([, name]) => name.startsWith("--v6-"))).toBe(true);
});
