// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const path = vi.hoisted(() => ({ current: "/bibliotheque" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.current }));

import { BottomNav } from "./BottomNav";
import { PLUS_LINKS, visibleNavLinks } from "./nav-links";

afterEach(() => { cleanup(); path.current = "/bibliotheque"; });

const main = () => screen.getByRole("navigation", { name: "Navigation principale" });

describe("barre de navigation mobile", () => {
  it("affiche les cinq entrées puis « Plus », Ce soir en premier", () => {
    render(<BottomNav towerLink />);
    const links = within(main()).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(visibleNavLinks(true).map(({ href }) => href));
    expect(links[0].getAttribute("href")).toBe("/");
    expect(links[0].textContent).toContain("Ce soir");
    expect(links).toHaveLength(5);
    expect(within(main()).getByRole("button", { name: "Plus" })).toBeTruthy();
  });

  it("sans l'interrupteur Tower : quatre entrées et « Plus »", () => {
    render(<BottomNav />);
    expect(within(main()).getAllByRole("link")).toHaveLength(4);
    expect(within(main()).queryByRole("link", { name: /Tower/ })).toBeNull();
  });

  it("signale la section courante par aria-current et un repère visible, jamais par la couleur seule", () => {
    render(<BottomNav towerLink />);
    const active = within(main()).getByRole("link", { name: "Jeux" });
    expect(active.getAttribute("aria-current")).toBe("page");
    expect(active.querySelector('[class*="bg-accent"]')).not.toBeNull();
    for (const link of within(main()).getAllByRole("link")) {
      if (link === active) continue;
      expect(link.getAttribute("aria-current")).toBeNull();
      expect(link.querySelector('[class*="bg-accent"]')).toBeNull();
    }
  });

  it.each([
    ["/calendrier", "Soirées"],
    ["/roulette", "Soirées"],
    ["/tournois", "Soirées"],
    ["/potes", "Moi"],
    ["/equipes", "Moi"],
    ["/saisons", "Tower"],
    ["/wishlist", "Jeux"],
  ])("%s active l'entrée %s", (route, label) => {
    path.current = route;
    render(<BottomNav towerLink />);
    expect(within(main()).getByRole("link", { name: label }).getAttribute("aria-current")).toBe("page");
  });

  it("« Plus » ouvre une feuille avec Guide, Soutiens, Tournois, Classement des jeux et Réglages, et se ferme au choix", async () => {
    render(<BottomNav towerLink features={{ boosters: true }} />);
    await userEvent.click(within(main()).getByRole("button", { name: "Plus" }));
    const dialog = screen.getByRole("dialog");
    const links = within(dialog).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(PLUS_LINKS.map(({ label }) => label));
    await userEvent.click(within(dialog).getByRole("link", { name: "Guide" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("« Plus » est actif sur une de ses pages (hors section)", () => {
    path.current = "/guide";
    render(<BottomNav towerLink />);
    expect(within(main()).getByRole("button", { name: "Plus" }).querySelector('[class*="bg-accent"]')).not.toBeNull();
    for (const link of within(main()).getAllByRole("link")) expect(link.getAttribute("aria-current")).toBeNull();
  });
});
