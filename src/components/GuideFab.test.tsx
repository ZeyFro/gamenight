// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.path }));

import { GuideFab } from "./GuideFab";

/** A15 (audit visuel du 23/11/2026) : le « ? » flottant disparaît de l'accueil, pas de tout le site. */
beforeEach(() => {
  mocks.path = "/";
});
afterEach(cleanup);

describe("« ? » flottant du guide (A15)", () => {
  it("ne s'affiche pas sur l'accueil ni sur son aperçu", () => {
    const home = render(<GuideFab />);
    expect(home.container.querySelector("a[href='/guide']")).toBeNull();
    home.unmount();
    mocks.path = "/accueil-v2";
    const preview = render(<GuideFab />);
    expect(preview.container.querySelector("a[href='/guide']")).toBeNull();
  });

  it("reste accessible depuis les autres pages", () => {
    mocks.path = "/classement";
    const { container } = render(<GuideFab />);
    const link = container.querySelector("a[href='/guide']");
    expect(link?.getAttribute("aria-label")).toBe("Comment ça marche");
  });
});
