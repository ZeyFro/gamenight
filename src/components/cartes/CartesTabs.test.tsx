// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ usePathname: () => "/cartes/calendrier" }));
import { CartesTabs } from "./CartesTabs";

afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const open = () => {
  for (const name of ["TCG_ENABLED", "TCG_USAGES_ENABLED", "CARD_TRADES_ENABLED", "POTES_FRIENDS_ENABLED", "CARD_EXTRAS_ENABLED", "V6_ENABLED", "NEW_DESIGN_ENABLED"]) vi.stubEnv(name, "true");
};

it("les cinq onglets tiennent sur une seule ligne défilable, et l'onglet ouvert est ramené à l'écran", () => {
  open();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return (this.getAttribute("aria-current") === "page" ? { left: 400, width: 100 } : { left: 0, width: 300 }) as DOMRect;
  });
  render(<CartesTabs active="/cartes/calendrier" />);
  const nav = screen.getByRole("navigation", { name: "Pages des cartes" });
  expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual(["Boosters", "Album", "Atelier", "Échanges", "À venir"]);
  expect(nav.className).not.toContain("flex-wrap");
  expect(nav.className).toContain("gn-scroll-x");
  expect(nav.scrollLeft).toBe(300);
});
