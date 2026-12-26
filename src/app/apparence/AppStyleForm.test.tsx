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

it("« Classique » ne touche jamais à la couleur libre, un pack déjà choisi non plus", () => {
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
