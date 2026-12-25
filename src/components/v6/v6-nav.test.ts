import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLUS_LINKS, SECTION_TABS, featureLinks, sectionTabsFor, visibleNavLinks } from "@/components/nav-links";
import { v6Current, v6More, v6Nav, v6PlusActive, type V6Features } from "./v6-nav";

const ALL: V6Features = { tower: true, cards: true, missions: true, pass: true, notifications: true, ideas: true, recap: true, factions: true, assistant: true, miniGames: true };
const NONE: V6Features = { tower: false, cards: false, missions: false, pass: false, notifications: false, ideas: false, recap: false, factions: false, assistant: false, miniGames: false };
const NEW_PAGES = [["recap", "Bilan", "/bilan"], ["factions", "Factions", "/factions"], ["assistant", "Assistant", "/assistant"], ["miniGames", "Mini-jeux", "/mini-jeux"]] as const;
const hrefs = (links: { href: string }[]) => links.map(({ href }) => href);
const more = (features: V6Features) => v6More(features).flatMap(({ links }) => hrefs(links));

describe("navigation du cadre V6", () => {
  it("reprend les entrées de la maquette, dans son ordre", () => {
    const { play, mine, mobile, mobileMore } = v6Nav(ALL);
    expect([...play, ...mine].map(({ label }) => label)).toEqual(["Accueil", "Soirées", "Jeux", "The Tower", "Factions", "Mini-jeux", "Assistant", "Cartes", "Missions", "Pass de saison", "Bilan", "Boutique", "Profil"]);
    expect(mobile.map(({ label }) => label)).toEqual(["Accueil", "Soirées", "Cartes", "Profil"]);
    expect(hrefs(mobileMore)).toEqual(["/bibliotheque", "/tower", "/factions", "/mini-jeux", "/assistant", "/missions", "/pass", "/bilan", "/profil/boutique"]);
  });

  it("n'annonce aucune page fermée", () => {
    const { play, mine, mobile } = v6Nav(NONE);
    expect(hrefs([...play, ...mine])).toEqual(["/", "/sessions", "/bibliotheque", "/profil/boutique", "/profil"]);
    expect(hrefs(mobile)).toEqual(["/", "/sessions", "/profil"]);
    for (const href of ["/classement", "/saisons", "/ascension", "/notifications", "/cartes", "/missions", "/pass", "/tower", "/idees", "/bilan", "/factions", "/assistant", "/mini-jeux"]) expect(more(NONE)).not.toContain(href);
  });

  it.each(NEW_PAGES)("l'interrupteur %s n'ajoute que « %s », aussi sur téléphone", (feature, label, href) => {
    const entries = (features: V6Features) => [...v6Nav(features).play, ...v6Nav(features).mine];
    const on = { ...NONE, [feature]: true };
    expect(entries(on).filter((link) => !hrefs(entries(NONE)).includes(link.href)).map((link) => [link.label, link.href])).toEqual([[label, href]]);
    expect(entries(on)).toHaveLength(entries(NONE).length + 1);
    expect(hrefs(v6Nav(on).mobileMore)).toContain(href);
    expect(v6More(on)).toEqual(v6More(NONE));
    expect(v6Current(href)).toBe(href);
    expect(v6PlusActive(href, on)).toBe(true);
  });

  const COMBOS = Array.from({ length: 128 }, (_, n): V6Features => ({ tower: Boolean(n & 1), cards: Boolean(n & 2), missions: Boolean(n & 4), pass: Boolean(n & 16), notifications: Boolean(n & 8), ideas: Boolean(n & 32), recap: Boolean(n & 64), factions: Boolean(n & 64), assistant: Boolean(n & 64), miniGames: Boolean(n & 64) }));
  it.each(COMBOS)("mène exactement aux pages du menu actuel, sur ordinateur et téléphone : %o", (features) => {
    const { play, mine, mobile, mobileMore } = v6Nav(features);
    const today = new Set([
      ...hrefs([...visibleNavLinks(features.tower)]), ...hrefs([...PLUS_LINKS]), ...hrefs(featureLinks({ cards: features.cards, missions: features.missions, newDesign: true })),
      // Le pass n’existe qu’en V6 : aucun lien dans l’ancien menu.
      ...(features.pass ? ["/pass"] : []),
      // La boîte à idées n’existe qu’en V6 : aucun lien dans l’ancien menu.
      ...(features.ideas ? ["/idees"] : []),
      // Pages des lots « nouveaux » : elles aussi n’existent qu’en V6.
      ...NEW_PAGES.filter(([feature]) => features[feature]).map(([, , href]) => href),
      ...SECTION_TABS.flatMap(({ tabs }) => hrefs([...(sectionTabsFor(tabs[0].href, features)?.tabs ?? [])])),
    ]);
    for (const reachable of [[...hrefs([...play, ...mine]), ...more(features)], [...hrefs([...mobile, ...mobileMore]), ...more(features)]]) {
      expect(reachable.toSorted()).toEqual([...today].toSorted());
    }
  });

  it("« Plus » du téléphone s'allume sur ses propres pages seulement", () => {
    for (const path of ["/bibliotheque", "/tower", "/classement", "/missions", "/profil/boutique", "/guide", "/soutiens", "/idees", "/apparence", "/mini-jeux/quiz"]) expect(v6PlusActive(path, ALL), path).toBe(true);
    for (const path of ["/", "/sessions", "/calendrier", "/cartes/album", "/profil", "/potes", "/admin"]) expect(v6PlusActive(path, ALL), path).toBe(false);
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
