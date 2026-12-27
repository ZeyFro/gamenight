import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NAV_LINKS, PLUS_LINKS, plusLinks, SECTION_TABS, featureLinks, isNavLinkActive, sectionTabsFor, visibleNavLinks } from "./nav-links";
import { SIDEBAR_GROUPS, activeSidebarHref, sidebarGroups } from "./app/Sidebar";
import { v6More } from "./v6/v6-nav";

function pageFile(href: string) {
  return join(process.cwd(), href === "/" ? "src/app/page.tsx" : `src/app${href.replace(/\/$/, "")}/page.tsx`);
}

const flags = { notifications: true, tower: true };

describe("cohérence de la navigation", () => {
  it("propose les cinq entrées dans l'ordre : Ce soir, Soirées, Jeux, Tower, Moi", () => {
    expect(NAV_LINKS.map(({ label }) => label)).toEqual(["Ce soir", "Soirées", "Jeux", "Tower", "Moi"]);
    expect(PLUS_LINKS.map(({ label }) => label)).toEqual(["Bien démarrer", "Guide", "Soutiens", "Tournois", "Classement des jeux", "Réglages"]);
  });

  it("ne propose chaque destination et chaque icône qu'une fois dans la barre basse", () => {
    const hrefs = NAV_LINKS.map(({ href }) => href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(new Set(NAV_LINKS.map(({ icon }) => icon)).size).toBe(NAV_LINKS.length);
  });

  it("Tower n'apparaît que derrière son interrupteur", () => {
    expect(visibleNavLinks(false).map(({ href }) => href)).not.toContain("/tower");
    expect(visibleNavLinks(true).map(({ href }) => href)).toContain("/tower");
    expect(visibleNavLinks(true)).toHaveLength(5);
  });

  it("le tiroir reprend les mêmes entrées que la barre basse, puis « Plus »", () => {
    expect(SIDEBAR_GROUPS.map(({ label }) => label)).toEqual(["Menu", "Plus"]);
    expect(sidebarGroups(true)[0].links.map(({ href }) => href)).toEqual(NAV_LINKS.map(({ href }) => href));
    expect(sidebarGroups(true)[1].links.map(({ href }) => href)).toEqual(plusLinks().map(({ href }) => href));
  });

  it("ne met ni « À vérifier » ni « Jeux gratuits » dans le menu", () => {
    const hrefs = [...NAV_LINKS, ...PLUS_LINKS, ...SECTION_TABS.flatMap(({ tabs }) => tabs)].map(({ href }) => href);
    expect(hrefs).not.toContain("/bibliotheque/a-verifier");
    expect(hrefs).not.toContain("/jeux-gratuits");
  });

  // Aucune entrée de nav ni aucun onglet ne doit mener à une page inexistante.
  it("pointe uniquement vers des pages qui existent", () => {
    const hrefs = [...NAV_LINKS, ...PLUS_LINKS, ...SECTION_TABS.flatMap(({ tabs }) => tabs)].map(({ href }) => href);
    for (const href of hrefs) expect(existsSync(pageFile(href)), `page absente pour ${href}`).toBe(true);
    for (const route of NAV_LINKS.flatMap(({ match }) => match)) expect(existsSync(pageFile(route)), `page absente pour ${route}`).toBe(true);
  });

  it("les anciennes adresses activent l'entrée qui les contient", () => {
    const active = (path: string) => NAV_LINKS.filter((link) => isNavLinkActive(path, link)).map(({ label }) => label);
    expect(active("/")).toEqual(["Ce soir"]);
    for (const path of ["/sessions", "/sessions/abc", "/calendrier", "/roulette", "/roulette/x", "/tournois", "/tournois/creer"]) expect(active(path), path).toEqual(["Soirées"]);
    for (const path of ["/bibliotheque", "/bibliotheque/groupe", "/bibliotheque/a-verifier", "/wishlist"]) expect(active(path), path).toEqual(["Jeux"]);
    for (const path of ["/tower", "/tower/palmares", "/classement", "/saisons", "/ascension"]) expect(active(path), path).toEqual(["Tower"]);
    for (const path of ["/profil", "/profil/badges", "/potes", "/potes/1", "/equipes", "/notifications"]) expect(active(path), path).toEqual(["Moi"]);
    expect(active("/guide")).toEqual([]);
  });

  it("chaque route citée par une entrée est dans une seule entrée", () => {
    const routes = NAV_LINKS.flatMap(({ match }) => match);
    expect(new Set(routes).size).toBe(routes.length);
  });
});

describe("onglets de section", () => {
  it("Soirées regroupe Soirées, Calendrier, Roulette et Tournois", () => {
    const section = sectionTabsFor("/calendrier", flags);
    expect(section?.tabs.map(({ label }) => label)).toEqual(["Soirées", "Calendrier", "Roulette", "Tournois"]);
    expect(section?.active).toBe("/calendrier");
    expect(sectionTabsFor("/tournois/", flags)?.active).toBe("/tournois");
  });

  it("Tower regroupe défis, classement, saisons et ascension, seulement si Tower est allumé", () => {
    expect(sectionTabsFor("/saisons", flags)?.tabs.map(({ label }) => label)).toEqual(["Défis", "Classement", "Saisons", "Ascension"]);
    expect(sectionTabsFor("/saisons", { ...flags, tower: false })).toBeNull();
  });

  it("Moi regroupe profil, potes, équipes et notifications (celle-ci derrière son interrupteur)", () => {
    expect(sectionTabsFor("/potes", flags)?.tabs.map(({ label }) => label)).toEqual(["Profil", "Potes", "Familles", "Notifications"]);
    expect(sectionTabsFor("/potes", { ...flags, notifications: false })?.tabs.map(({ label }) => label)).toEqual(["Profil", "Potes", "Familles"]);
  });

  it("pas de barre sur les pages de détail ni hors section", () => {
    for (const path of ["/sessions/abc", "/potes/1", "/profil/badges", "/bibliotheque", "/guide", "/"]) expect(sectionTabsFor(path, flags), path).toBeNull();
  });
});

describe("liens derrière un interrupteur", () => {
  const labels = (features: Parameters<typeof featureLinks>[0]) => featureLinks(features).map(({ label }) => label);
  it("n'ajoute rien quand tout est éteint : les groupes sont exactement ceux d'avant", () => {
    expect(labels({})).toEqual([]);
    expect(sidebarGroups(false, { cards: false, missions: false, newDesign: false })).toBe(SIDEBAR_GROUPS);
  });
  it("Cartes et Missions suivent chacun leur interrupteur", () => {
    expect(labels({ cards: true })).toEqual(["Cartes"]);
    expect(labels({ missions: true })).toEqual(["Missions"]);
  });
  it("le nouveau design ajoute Boutique et Apparence, actifs sur leur page", () => {
    expect(labels({ newDesign: true })).toEqual(["Boutique", "Apparence"]);
    const groups = sidebarGroups(true, { cards: true, missions: true, newDesign: true });
    expect(groups.map(({ label }) => label)).toEqual(["Menu", "Mon univers", "Plus"]);
    expect(activeSidebarHref("/profil/boutique", groups)).toBe("/profil/boutique");
    expect(activeSidebarHref("/cartes/album", groups)).toBe("/cartes");
  });
});

describe("lien « Soutiens » (#1199)", () => {
  const hrefs = (boosters: boolean) => ({
    plus: plusLinks(boosters).map(({ href }) => href),
    sidebar: sidebarGroups(false, { boosters }).flatMap(({ links }) => links.map(({ href }) => href)),
    v6: v6More({ tower: true, cards: true, missions: true, pass: true, notifications: true, recap: true, factions: true, miniGames: true, ideas: true, boosters }).flatMap(({ links }) => links.map(({ href }) => href)),
  });

  it("disparaît des trois menus quand la page est éteinte, et revient allumée", () => {
    for (const links of Object.values(hrefs(false))) expect(links).not.toContain("/soutiens");
    for (const links of Object.values(hrefs(true))) expect(links).toContain("/soutiens");
  });
});
