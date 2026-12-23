import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NAV_LINKS, PLUS_LINKS, SECTION_TABS, featureLinks } from "@/components/nav-links";
import { v6Current, v6More, v6Nav, type V6Features } from "./v6-nav";

const ALL: V6Features = { tower: true, cards: true, missions: true, notifications: true };
const NONE: V6Features = { tower: false, cards: false, missions: false, notifications: false };
const hrefs = (links: { href: string }[]) => links.map(({ href }) => href);
const more = (features: V6Features) => v6More(features).flatMap(({ links }) => hrefs(links));

describe("navigation du cadre V6", () => {
  it("reprend les entrées de la maquette, dans son ordre", () => {
    const { play, mine, mobile, mobileMore } = v6Nav(ALL);
    expect([...play, ...mine].map(({ label }) => label)).toEqual(["Accueil", "Soirées", "Jeux", "The Tower", "Cartes", "Missions", "Boutique", "Profil"]);
    expect(mobile.map(({ label }) => label)).toEqual(["Accueil", "Soirées", "Cartes", "Boutique", "Profil"]);
    expect(hrefs(mobileMore)).toEqual(["/bibliotheque", "/tower", "/missions"]);
  });

  it("n'annonce aucune page fermée", () => {
    const { play, mine, mobile } = v6Nav(NONE);
    expect(hrefs([...play, ...mine])).toEqual(["/", "/sessions", "/bibliotheque", "/profil/boutique", "/profil"]);
    expect(hrefs(mobile)).toEqual(["/", "/sessions", "/profil/boutique", "/profil"]);
    for (const href of ["/classement", "/saisons", "/ascension", "/notifications", "/cartes", "/missions", "/tower"]) expect(more(NONE)).not.toContain(href);
  });

  it("garde atteignable chaque destination de la navigation actuelle, une seule fois", () => {
    const { play, mine, mobile, mobileMore } = v6Nav(ALL);
    const today = [NAV_LINKS, PLUS_LINKS, featureLinks({ cards: true, missions: true, newDesign: true }), SECTION_TABS.flatMap(({ tabs }) => tabs)].flatMap((links) => hrefs([...links]));
    for (const reachable of [[...hrefs([...play, ...mine]), ...more(ALL)], [...hrefs([...mobile, ...mobileMore]), ...more(ALL)]]) {
      expect(new Set(reachable).size).toBe(reachable.length);
      expect([...new Set(today)].filter((href) => !reachable.includes(href))).toEqual([]);
    }
  });

  it("active une seule entrée, la plus précise", () => {
    expect(v6Current("/")).toBe("/");
    expect(v6Current("/profil/boutique")).toBe("/profil/boutique");
    expect(v6Current("/profil/parametres")).toBe("/profil");
    expect(v6Current("/calendrier")).toBe("/sessions");
    expect(v6Current("/classement")).toBe("/tower");
    expect(v6Current("/cartes/album/minecraft")).toBe("/cartes");
    expect(v6Current("/admin")).toBeUndefined();
  });
});

it.each(["v6.css", "v6-cadre.css"])("%s ne vise que des classes v6 : sans composant V6, aucune page ne change", (file) => {
  const css = readFileSync(`src/components/v6/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].map(([, selector]) => selector.trim()).filter((selector) => !selector.startsWith("@"));
  expect(selectors.length).toBeGreaterThan(20);
  // Une virgule hors parenthèses sépare deux sélecteurs : chacun doit nommer une classe v6. Seul le premier bloc de v6.css s'en passe : il ne pose que des variables --v6-*.
  const loose = selectors.flatMap((selector) => selector.split(/,(?![^()]*\))/)).filter((selector) => !/\.v6-|\[class\*="v6-/.test(selector));
  expect(loose).toEqual(file === "v6.css" ? ["html.gn-v5"] : []);
  const variables = /html\.gn-v5 \{([^}]*)\}/.exec(css)?.[1] ?? "";
  expect([...variables.matchAll(/(--[\w-]+):/g)].every(([, name]) => name.startsWith("--v6-"))).toBe(true);
});
