// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_APP_STYLE } from "@/lib/app-style";
import { setAppearance } from "@/lib/appearance-client";
import { AppStyleForm } from "./AppStyleForm";

vi.mock("@/lib/appearance-client", () => ({ setAppearance: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.mocked(setAppearance).mockClear();
});

it("« Classique » rend la couleur que le joueur avait avant le pack", () => {
  // Le vrai `setAppearance` note le choix sur <html> : c'est là que la couleur courante est relue.
  vi.mocked(setAppearance).mockImplementation(({ mode, color }) => { document.documentElement.dataset.gnAppearance = `${mode}.${color.slice(1)}`; });
  const color = () => document.documentElement.dataset.gnAppearance;
  document.documentElement.dataset.gnAppearance = "light.123456";
  render(<AppStyleForm initial={DEFAULT_APP_STYLE} soundEnabled={false} xpBar={false} />);
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("Océan");
  click("Grenat");
  expect(color()).toBe("light.fa6e73");
  expect(document.cookie).toContain("gn_style=braise.classique.classique.123456");
  click("Classique");
  expect(color()).toBe("light.123456");
  expect(document.cookie).toContain("gn_style=classique.classique.classique");
  // Couleur choisie à la main pendant qu'un pack est actif : elle reste.
  click("Sapin");
  document.documentElement.dataset.gnAppearance = "light.abcdef";
  click("Classique");
  expect(color()).toBe("light.abcdef");
});

it("pack choisi avant la mémorisation : « Classique » remet la couleur par défaut", () => {
  vi.mocked(setAppearance).mockImplementation(() => {});
  document.documentElement.dataset.gnAppearance = "dark.589aff";
  render(<AppStyleForm initial={{ ...DEFAULT_APP_STYLE, pack: "ocean" }} soundEnabled={false} xpBar={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Classique" }));
  expect(vi.mocked(setAppearance).mock.calls[0][0]).toMatchObject({ color: "#8b5cf6" });
});

it("« Classique » déjà choisi ne touche pas à la couleur libre, un pack déjà choisi non plus", () => {
  delete document.documentElement.dataset.gnAppearance;
  render(<AppStyleForm initial={DEFAULT_APP_STYLE} soundEnabled={false} xpBar={false} />);
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  click("Classique");
  expect(setAppearance).not.toHaveBeenCalled();
  click("Grenat");
  click("Grenat");
  expect(setAppearance).toHaveBeenCalledTimes(1);
  expect(vi.mocked(setAppearance).mock.calls[0][0]).toMatchObject({ color: "#fa6e73" });
  click("Classique");
  expect(setAppearance).toHaveBeenCalledTimes(1);
  expect(document.documentElement.getAttribute("data-gn-pack")).toBe("classique");
});
