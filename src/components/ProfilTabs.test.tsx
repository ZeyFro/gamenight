// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const nav = vi.hoisted(() => ({ path: "/profil" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
import { ProfilTabs } from "./ProfilTabs";
afterEach(cleanup);

const bar = () => within(screen.getByRole("navigation", { name: "Onglets du profil" }));

describe("ProfilTabs : 5 onglets", () => {
  it("affiche exactement Aperçu, Défis, Jeux et rôles, Récompenses, Réglages vers leur page d'arrivée", () => {
    nav.path = "/profil";
    render(<ProfilTabs />);
    const links = bar().getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Aperçu", "Défis", "Jeux et rôles", "Récompenses", "Réglages"]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/profil", "/profil/defis", "/profil/jeux", "/profil/superlatifs", "/profil/parametres"]);
  });

  it.each([
    ["/profil", "Aperçu"],
    ["/profil/historique", "Aperçu"],
    ["/profil/defis", "Défis"],
    ["/profil/jeux", "Jeux et rôles"],
    ["/profil/roles", "Jeux et rôles"],
    ["/profil/tierlist", "Jeux et rôles"],
    ["/profil/badges", "Récompenses"],
    ["/profil/boutique", "Récompenses"],
    ["/profil/parametres", "Réglages"],
    ["/profil/compte", "Réglages"],
  ])("%s allume l'onglet %s (et lui seul)", (path, label) => {
    nav.path = path;
    render(<ProfilTabs showAccount showCustomization />);
    const current = bar().getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([label]);
  });

  it("centre l'onglet ouvert en faisant défiler la barre, jamais la page (A48)", () => {
    nav.path = "/profil/parametres";
    const page = vi.fn();
    vi.stubGlobal("scrollTo", page);
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    const rects = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return (this.getAttribute("aria-current") === "page" ? { left: 400, width: 100 } : { left: 0, width: 300 }) as DOMRect;
    });
    render(<ProfilTabs />);
    expect(screen.getByRole("navigation", { name: "Onglets du profil" }).firstElementChild!.scrollLeft).toBe(300);
    expect(page).not.toHaveBeenCalled();
    expect(into).not.toHaveBeenCalled();
    rects.mockRestore();
    vi.unstubAllGlobals();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it("liste les pages de l'onglet actif et marque la page ouverte", () => {
    nav.path = "/profil/badges";
    render(<ProfilTabs showCustomization />);
    const pages = within(screen.getByRole("navigation", { name: /Pages de l’onglet Récompenses/ }));
    expect(pages.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/profil/superlatifs", "/profil/badges", "/ascension", "/profil/boutique", "/profil/personnalisation"]);
    expect(pages.getByRole("link", { name: "Badges" }).getAttribute("aria-current")).toBe("page");
    // Sans `relative`, la zone tactile de 44 px (pseudo-élément absolu) recouvre la page et capte les touchers.
    for (const link of pages.getAllByRole("link")) expect(link.classList.contains("relative")).toBe(true);
  });

  it("masque Personnalisation et Compte tant que leur interrupteur est éteint", () => {
    nav.path = "/profil/parametres";
    render(<ProfilTabs />);
    expect(screen.queryByRole("link", { name: "Compte et données" })).toBeNull();
    cleanup();
    nav.path = "/profil/badges";
    render(<ProfilTabs />);
    expect(screen.queryByRole("link", { name: "Personnalisation" })).toBeNull();
  });
});
