// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
vi.mock("next/navigation", () => ({ usePathname: () => "/calendrier" }));
vi.mock("./MotionBackground", () => ({ MotionToggle: () => <button>Animations</button> }));
import { SIDEBAR_GROUPS, Sidebar, activeSidebarHref, sidebarGroups } from "./Sidebar";
afterEach(cleanup);

describe("navigation complète desktop/mobile", () => {
  it("un seul lien actif : « Soirées » pour /calendrier, avec les entrées et « Plus » du menu", () => {
    render(<Sidebar user={{ name: "Joueur", avatar: null, level: 4, xp: 650 }} features={{ boosters: true }} />);
    const nav = within(screen.getByRole("navigation", { name: "Navigation principale" }));
    expect(nav.getByRole("link", { name: "Soirées" }).getAttribute("aria-current")).toBe("page");
    expect(nav.getByRole("link", { name: "Moi" }).getAttribute("aria-current")).toBeNull();
    for (const name of ["Ce soir", "Jeux", "Guide", "Soutiens", "Tournois", "Classement des jeux", "Réglages"]) expect(nav.getByRole("link", { name })).toBeTruthy();
    for (const name of ["À vérifier", "Jeux gratuits"]) expect(nav.queryByRole("link", { name })).toBeNull();
    expect(activeSidebarHref("/profil/badges")).toBe("/profil");
    expect(activeSidebarHref("/profil/parametres")).toBe("/profil/parametres");
    expect(activeSidebarHref("/")).toBe("/");
    expect(activeSidebarHref("/potes")).toBe("/profil");
  });
  it("le menu mobile contient les autres parcours et se ferme au choix d'une page", async () => {
    render(<Sidebar user={{ name: "Joueur", avatar: null, level: 4, xp: 650 }} />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir le menu" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("link", { name: "Tournois" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// V3-15 : « Tower » n'entre dans la navigation que derrière NAV_TOWER_ENABLED (prop `towerLink`).
describe("lien « Tower » (V3-15)", () => {
  const user = { name: "Joueur", avatar: null, level: 4, xp: 650 };

  it("éteint : aucun lien et les groupes sont exactement ceux d'avant", async () => {
    expect(sidebarGroups(false)).toBe(SIDEBAR_GROUPS);
    render(<Sidebar user={user} />);
    expect(within(screen.getByRole("navigation", { name: "Navigation principale" })).queryByRole("link", { name: "Tower" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir le menu" }));
    expect(within(screen.getByRole("dialog")).queryByRole("link", { name: "Tower" })).toBeNull();
  });

  it("allumé : le lien est dans la barre latérale (groupe Menu, avant Moi) et dans le menu mobile", async () => {
    render(<Sidebar user={user} towerLink />);
    const desktop = within(screen.getByRole("navigation", { name: "Navigation principale" }));
    expect(desktop.getByRole("link", { name: "Tower" }).getAttribute("href")).toBe("/tower");
    const menu = sidebarGroups(true).find(({ label }) => label === "Menu");
    expect(menu?.links.map(({ label }) => label)).toEqual(["Ce soir", "Soirées", "Jeux", "Tower", "Moi"]);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir le menu" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("link", { name: "Tower" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("allumé : /tower, /classement, /saisons et /ascension activent Tower, sans toucher « Plus »", () => {
    const groups = sidebarGroups(true);
    for (const path of ["/tower", "/tower/propositions", "/classement", "/saisons", "/ascension"]) expect(activeSidebarHref(path, groups), path).toBe("/tower");
    expect(activeSidebarHref("/tower", SIDEBAR_GROUPS)).toBeUndefined();
    expect(groups.find(({ label }) => label === "Plus")).toEqual(SIDEBAR_GROUPS.find(({ label }) => label === "Plus"));
  });
});
